// The calendar, on the headless kernel.
//
// The kernel owns everything that is a decision: which day the roving tab stop is
// on, what a key moves to, which day a click reports, the month the grid shows
// when the host does not steer it, and the attributes and ARIA each cell carries.
// It owns no element: the adapter renders the grid, the week rows, the weekday
// header and the (optional) month/year selects, and a cell's DOM focus follows
// `focusDay` in the adapter because the kernel cannot reach a node.
//
// The date maths is imported, not written here: `calendarGrid`, `resolveFocus`
// and `moveFocus` hold the grid and keyboard rules. A slot cannot hold
// children, so the calendar's tree is published as roles:
//
//   root          the `div[role=grid]` itself: label, disabled/read-only state
//                 and the whole keyboard grammar.
//   frame         the `div[data-slot=calendar]` around the grid when `header` is
//                 on; absent otherwise.
//   header        the `div[data-calendar-header]` row.
//   heading       the `h2` with the month and year in the locale's words.
//   month/year    the two selects, with the value the shown month has. The
//                 options are `api.months()`/`api.years()`, because a slot
//                 carries attributes and not content.
//   weekdays      the `div[role=row]` holding the weekday names.
//   weekday       one `div[role=columnheader]`, addressed by column index.
//   week          one `div[role=row]`, addressed by week index.
//   day           one `div[role=gridcell]`, addressed by flat day index — the
//                 same index the roving tab stop is reported as.
//
// `data-part` is written on the day, grid, heading, month and year elements; the
// generated composition surface and the stylesheet select those hooks.
//
// @stable

import { bindCalendarRoot } from "../bindings/collection-behavior";
import { createGridFocus } from "../engines/grid";
import type { GridFocus } from "../engines/grid";
import {
  addMonths,
  compare,
  formatISODate,
  startOfMonth,
  weekdayNames,
} from "@bevelo/date";
import type { CivilDate, Weekday } from "@bevelo/date";
import {
  calendarGrid,
  DEFAULT_TODAY,
  moveFocus,
  resolveFocus,
} from "./calendar-logic";
import type { CalendarGrid, FocusBounds } from "./calendar-logic";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputKey, preventInputDefault } from "../kernel/input";
import { isRtl } from "../interactions/shared";
import type { AttrValue } from "../description";

export type PrimitiveCalendarOptions = {
  /** The month to show. Controlled: the host's value wins while it is supplied. */
  month?: CivilDate | undefined;
  /** The month an uncontrolled calendar opens on; read once, at creation. */
  defaultMonth?: CivilDate | undefined;
  /** What the calendar marks as today; never read from the clock. */
  today?: CivilDate | undefined;
  /** First column of the grid, 0 (Sunday) through 6 (Saturday). */
  weekStartsOn?: number | undefined;
  /** Whether the first and last rows include days of adjacent months. */
  showOutsideDays?: boolean | undefined;
  /** Whether every month occupies exactly six rows. */
  fixedWeeks?: boolean | undefined;
  /** The host's choice; reported on, never changed here. */
  selected?: CivilDate | undefined;
  /** Called for every day so a host can block dates. */
  isDateDisabled?: ((date: CivilDate) => boolean) | undefined;
  /** Disables the whole calendar: no tab stop, no selection. */
  disabled?: boolean | undefined;
  /** Keeps the grid reachable but refuses a selection. */
  readOnly?: boolean | undefined;
  /** BCP 47 tag for the weekday names, the heading and the month names. */
  locale?: string | undefined;
  /** Renders the frame with the heading and the month/year selects. */
  header?: boolean | undefined;
  /** Earliest day people may pick; also bounds the month/year selects. */
  min?: CivilDate | undefined;
  /** Latest day people may pick; also bounds the month/year selects. */
  max?: CivilDate | undefined;
  /** How many months show side by side; keys turn the calendar only past the last. */
  months?: number | undefined;
  /** Reports a month the heading's selects ask for. */
  onMonthChange?: ((month: CivilDate) => void) | undefined;
  /** Accessible name of the grid. */
  label?: string | undefined;
  /** Reports a chosen day. The host owns the state that follows. */
  onSelect?: ((date: CivilDate) => void) | undefined;
};

export type PrimitiveCalendarState = {
  /** The day the user moved to, if they have moved at all. */
  focusDay?: CivilDate;
  /** The month an uncontrolled calendar shows. */
  internalMonth: CivilDate;
};

/** What a render function receives for the grid (and for the frame). */
export type CalendarPartState = {
  readonly month: CivilDate;
  readonly monthIndex: number;
  readonly year: number;
  readonly heading: string;
  readonly focused: CivilDate;
  readonly tabStop: number;
  /**
   * The day a gesture moved to, as ISO text, or undefined before the first move.
   * It is the focus-follow signal an adapter uses; a host-driven month or
   * selection change does not set it.
   */
  readonly focusIso: string | undefined;
  readonly label: string;
  readonly disabled: boolean;
  readonly readOnly: boolean;
};

/** What a render function receives for one day cell. */
export type CalendarDayPartState = {
  readonly date: CivilDate;
  readonly iso: string;
  readonly day: number;
  readonly outside: boolean;
  readonly today: boolean;
  readonly selected: boolean;
  readonly disabled: boolean;
  /** Whether this cell is the roving tab stop. */
  readonly focused: boolean;
  readonly tabStop: boolean;
};

export type PrimitiveCalendarApi = {
  /** The visible grid and its focusable edges. */
  grid(): CalendarGrid;
  /** The rendered days in reading order. */
  days(): readonly CivilDate[];
  /** The day the roving tab index is on. */
  focusedDate(): CivilDate;
  /** Flat index of the tab stop, or -1 when the month has nowhere to stand. */
  tabStop(): number;
  /** The month in effect: the host's when `month` is supplied. */
  month(): CivilDate;
  /** The twelve month choices, in the locale's words, with their bounds. */
  months(): readonly CalendarMonthChoice[];
  /** The years the year select offers, bounded by min/max. */
  years(): readonly number[];
  /** The seven column names, starting at `weekStartsOn`. */
  weekdayNames(): readonly string[];
  /** The month and year a heading shows. */
  heading(): string;
  /** Whether a day is blocked by min/max or the host's predicate. */
  isDisabled(date: CivilDate): boolean;
  /** Moves the roving tab stop, without reporting a selection. */
  moveTo(date: CivilDate): void;
  /** Reports a chosen day, unless disabled/read-only/blocked. */
  select(date: CivilDate): void;
  /** Asks for a month from the heading's selects. */
  pickMonth(target: CivilDate): void;
  /**
   * Runs the grid's keyboard grammar and reports whether the key was handled
   * (the adapter calls preventDefault when it was).
   */
  handleKey(key: string, modifiers?: CalendarKeyModifiers): boolean;
};

/** What changes a key's meaning: Shift turns Page keys into years, and RTL swaps Left and Right. */
export interface CalendarKeyModifiers {
  readonly shiftKey?: boolean | undefined;
  readonly rtl?: boolean | undefined;
}

export interface CalendarMonthChoice {
  readonly value: number;
  readonly label: string;
  /** The month is outside min/max. */
  readonly disabled: boolean;
}

/** Wraps any number into the 0..6 weekday the date package expects. */
function asWeekday(value: number): Weekday {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return (((Math.trunc(value) % 7) + 7) % 7) as Weekday;
}

/** Whether the host blocks a day: min/max first, then the predicate. */
function isDisabledAt(options: PrimitiveCalendarOptions, date: CivilDate): boolean {
  if (options.min !== undefined && compare(date, options.min) < 0) {
    return true;
  }
  if (options.max !== undefined && compare(date, options.max) > 0) {
    return true;
  }
  return options.isDateDisabled?.(date) === true;
}

// The earliest and latest days a key can reach when no min or max is set.
const FIRST_DAY: CivilDate = { year: 1, month: 1, day: 1 };
const LAST_DAY: CivilDate = { year: 9999, month: 12, day: 31 };

/** The range keys move through: min to max, not just the days the grid shows. */
function keyBoundsOf(options: PrimitiveCalendarOptions): FocusBounds {
  return {
    first: options.min ?? FIRST_DAY,
    last: options.max ?? LAST_DAY,
    weekStartsOn: asWeekday(options.weekStartsOn ?? 0),
    // Keys stay inside min..max, so only the host's own blocking is left to ask.
    ...(options.isDateDisabled === undefined ? {} : { isDateDisabled: options.isDateDisabled }),
  };
}

/** The key a stroke means: Left and Right swap right to left, and Shift+Page moves a year. */
function calendarKey(key: string, modifiers: CalendarKeyModifiers | undefined): string {
  if (modifiers?.rtl === true && (key === "ArrowLeft" || key === "ArrowRight")) {
    return key === "ArrowLeft" ? "ArrowRight" : "ArrowLeft";
  }
  if (modifiers?.shiftKey === true && (key === "PageUp" || key === "PageDown")) {
    return key === "PageUp" ? "YearUp" : "YearDown";
  }
  return key;
}

/** The month in effect: `month` wins while the host supplies it. */
function shownMonth(options: PrimitiveCalendarOptions, state: PrimitiveCalendarState): CivilDate {
  return startOfMonth(options.month ?? state.internalMonth);
}

function gridOf(
  options: PrimitiveCalendarOptions,
  state: PrimitiveCalendarState,
): CalendarGrid {
  return calendarGrid({
    month: shownMonth(options, state),
    weekStartsOn: asWeekday(options.weekStartsOn ?? 0),
    showOutsideDays: options.showOutsideDays !== false,
    fixedWeeks: options.fixedWeeks === true,
  });
}

function daysOf(grid: CalendarGrid): readonly CivilDate[] {
  return grid.weeks.flat().map((cell) => cell.date);
}

/** Where a day sits in the rendered calendar, or -1 when it is not shown. */
function indexOfDay(days: readonly CivilDate[], date: CivilDate): number {
  for (let index = 0; index < days.length; index += 1) {
    if (compare(days[index]!, date) === 0) {
      return index;
    }
  }
  return -1;
}

/** The resolved focus day: the candidates `resolveFocus` documents. */
function focusedDay(
  grid: CalendarGrid,
  options: PrimitiveCalendarOptions,
  state: PrimitiveCalendarState,
): CivilDate {
  return resolveFocus(grid, {
    focus: state.focusDay,
    selected: options.selected,
    today: options.today ?? DEFAULT_TODAY,
    isDateDisabled: (date) => isDisabledAt(options, date),
  });
}

/** Builds a grid focus controller over the calendar's 7-column week matrix. */
function calendarGridFocus(options: PrimitiveCalendarOptions, grid: CalendarGrid): GridFocus {
  const days = daysOf(grid);
  return createGridFocus({
    rows: () => grid.weeks.length,
    columns: () => 7,
    isDisabled: (row, column) => {
      const date = days[row * 7 + column];
      return date === undefined || isDisabledAt(options, date);
    },
  });
}

/**
 * Flat index of the tab stop.
 *
 * `resolveFocus` names the day the calendar reports; the shared grid engine
 * re-validates it against the rendered cells (skipping disabled cells in
 * reading order wrapping once), so a resolved day the host blocked never becomes
 * a dead tab stop, and a disabled calendar has no stop at all.
 */
function tabStopIndex(
  options: PrimitiveCalendarOptions,
  state: PrimitiveCalendarState,
  grid: CalendarGrid,
): number {
  if (options.disabled === true) {
    return -1;
  }
  const days = daysOf(grid);
  const resolved = focusedDay(grid, options, state);
  const index = indexOfDay(days, resolved);
  if (index === -1) {
    return -1;
  }
  const focus = calendarGridFocus(options, grid);
  focus.focus(Math.floor(index / 7), index % 7);
  return focus.index();
}

// One formatter per locale: a header renders a heading and twelve month names,
// and constructing Intl objects inside a part read would do that on every patch.
const headingFormatters = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat | null>();
const monthFormatters = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat | null>();

function formatterFor(
  cache: Map<string, Intl.DateTimeFormat | null>,
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat | null {
  const cached = cache.get(locale);
  if (cached !== undefined) {
    return cached;
  }
  let formatter: Intl.DateTimeFormat | null;
  try {
    formatter = new Intl.DateTimeFormat(locale, options);
  } catch {
    formatter = null;
  }
  cache.set(locale, formatter);
  return formatter;
}

/** The month and year a heading shows, in the locale's own words. */
function headingText(month: CivilDate, locale: string): string {
  const formatter = formatterFor(headingFormatters, locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  if (formatter === null) {
    return `${String(month.year).padStart(4, "0")}-${String(month.month).padStart(2, "0")}`;
  }
  return formatter.format(new Date(Date.UTC(month.year, month.month - 1, 1)));
}

const dayFormatters = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat | null>();

/** A day's accessible name, its full date: "Friday, October 16, 2026". */
function dayLabel(date: CivilDate, locale: string): string {
  const formatter = formatterFor(dayFormatters, locale, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  if (formatter === null) {
    return formatISODate(date);
  }
  return formatter.format(new Date(Date.UTC(date.year, date.month - 1, date.day)));
}

/** A month's name alone, for the month select. */
function monthName(month: number, locale: string): string {
  const formatter = formatterFor(monthFormatters, locale, { month: "long", timeZone: "UTC" });
  if (formatter === null) {
    return String(month);
  }
  return formatter.format(new Date(Date.UTC(2024, month - 1, 1)));
}

export const calendarPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveCalendarOptions,
  PrimitiveCalendarState,
  PrimitiveCalendarApi
>({
  name: "calendar",
  defaults: {
    today: DEFAULT_TODAY,
    weekStartsOn: 0,
    showOutsideDays: true,
    fixedWeeks: false,
    disabled: false,
    readOnly: false,
    locale: "en-US",
    header: false,
    label: "Calendar",
  },
  options: {
    month: "value",
    defaultMonth: "value",
    today: "value",
    weekStartsOn: "number",
    showOutsideDays: "boolean",
    fixedWeeks: "boolean",
    selected: "value",
    isDateDisabled: "callback",
    disabled: "boolean",
    readOnly: "boolean",
    locale: "string",
    header: "boolean",
    min: "value",
    max: "value",
    months: "number",
    onMonthChange: "callback",
    label: "string",
    onSelect: "callback",
  },
  state: (options) => ({
    // The default month is consumed once; a later change is not a value the host
    // steers with, the same rule as any uncontrolled default.
    internalMonth: startOfMonth(
      options.month ?? options.defaultMonth ?? options.today ?? DEFAULT_TODAY,
    ),
  }),
  api: ({ get, set, options, emit }) => {
    const grid = (): CalendarGrid => gridOf(options(), get());
    const days = (): readonly CivilDate[] => daysOf(grid());
    const focused = (): CivilDate => focusedDay(grid(), options(), get());

    const monthChoices = (): readonly CalendarMonthChoice[] => {
      const current = options();
      const shown = shownMonth(current, get());
      return Array.from({ length: 12 }, (_, index) => {
        const value = index + 1;
        const optionMonth = startOfMonth({ year: shown.year, month: value, day: 1 });
        const blocked =
          (current.min !== undefined &&
            compare(optionMonth, startOfMonth(current.min)) < 0) ||
          (current.max !== undefined && compare(optionMonth, startOfMonth(current.max)) > 0);
        return {
          value,
          label: monthName(value, current.locale ?? "en-US"),
          disabled: blocked,
        };
      });
    };

    const yearChoices = (): readonly number[] => {
      const current = options();
      const shown = shownMonth(current, get());
      const first = current.min?.year ?? shown.year - 10;
      const last = current.max?.year ?? shown.year + 10;
      const years: number[] = [];
      for (let value = first; value <= last; value += 1) {
        years.push(value);
      }
      return years;
    };

    /** Moves the roving focus without reporting a choice. */
    const moveTo = (date: CivilDate): void => {
      // A copy, so the host cannot mutate the date the grid still holds.
      set({ focusDay: { ...date } });
    };

    /** Reports a chosen day, unless the calendar or the day refuses it. */
    const select = (date: CivilDate): void => {
      const current = options();
      if (current.disabled === true || current.readOnly === true) {
        // Read-only still moves focus — a keyboard user reading the grid needs it
        // — but it never reports a choice. Disabled does neither.
        if (current.disabled !== true) {
          moveTo(date);
        }
        return;
      }
      if (isDisabledAt(current, date)) {
        // A blocked day is not even a focus target on click: leaving the tab stop
        // where it was says "nothing happened" more clearly.
        return;
      }
      moveTo(date);
      emit("onSelect", { ...date });
      showMonthOf(date);
    };

    /** Turns the calendar to a month, kept within min and max. */
    const pickMonth = (target: CivilDate): void => {
      const current = options();
      let next = startOfMonth(target);
      if (current.min !== undefined && compare(next, startOfMonth(current.min)) < 0) {
        next = startOfMonth(current.min);
      }
      if (current.max !== undefined && compare(next, startOfMonth(current.max)) > 0) {
        next = startOfMonth(current.max);
      }
      if (current.month === undefined) {
        set({ internalMonth: next });
      }
      emit("onMonthChange", next);
      };

    /** Whether a day lies in one of the months the calendar shows side by side. */
    const isShown = (date: CivilDate): boolean => {
      const first = shownMonth(options(), get());
      const shown = Math.max(1, Math.floor(options().months ?? 1));
      const month = startOfMonth(date);
      return compare(month, first) >= 0 && compare(month, addMonths(first, shown - 1)) <= 0;
    };

    /** The day keys move from: the focused day in any month shown, else the grid's tab stop. */
    const keyFocus = (): CivilDate => {
      const day = get().focusDay;
      return day !== undefined && isShown(day) ? day : focused();
    };

    /** Turns the calendar when a day lies outside the months it shows. */
    const showMonthOf = (date: CivilDate): void => {
      const first = shownMonth(options(), get());
      const shown = Math.max(1, Math.floor(options().months ?? 1));
      const target = startOfMonth(date);
      if (compare(target, first) < 0) {
        pickMonth(target);
      } else if (compare(target, addMonths(first, shown - 1)) > 0) {
        pickMonth(addMonths(target, 1 - shown));
      }
    };

    return {
      grid,
      days,
      focusedDate: focused,
      tabStop: () => tabStopIndex(options(), get(), grid()),
      month: () => shownMonth(options(), get()),
      months: monthChoices,
      years: yearChoices,
      weekdayNames: () =>
        weekdayNames(options().locale ?? "en-US", asWeekday(options().weekStartsOn ?? 0)),
      heading: () => headingText(shownMonth(options(), get()), options().locale ?? "en-US"),
      isDisabled: (date) => isDisabledAt(options(), date),
      moveTo,
      select,
      pickMonth,
      handleKey(rawKey, modifiers) {
        const key = calendarKey(rawKey, modifiers);
        if (key === "Enter" || key === " " || key === "Spacebar") {
          // Enter and Space on the grid choose the day the tab stop is on, even
          // when every day is blocked (the report is what the host asked for).
          select(keyFocus());
          return true;
        }
        const next = moveFocus(keyFocus(), key, keyBoundsOf(options()));
        if (next === undefined) {
          // A blocked run gives no date: the key stays unhandled so the page
          // behind it can respond.
          return false;
        }
        showMonthOf(next);
        moveTo(next);
        return true;
      },
    };
  },
  slots: (state, options): Record<
    string,
    SlotDefinition<PrimitiveCalendarOptions, PrimitiveCalendarState, PrimitiveCalendarApi>
  > => {
    const headerOn = options.header === true;
    const todayIso = formatISODate(options.today ?? DEFAULT_TODAY);
    const selectedIso =
      options.selected === undefined ? undefined : formatISODate(options.selected);

    /** The grid both `root` and the state helpers read. */
    const gridState = (): CalendarPartState => {
      const grid = gridOf(options, state);
      const shown = shownMonth(options, state);
      return {
        month: shown,
        monthIndex: shown.month,
        year: shown.year,
        heading: headingText(shown, options.locale ?? "en-US"),
        focused: focusedDay(grid, options, state),
        tabStop: tabStopIndex(options, state, grid),
        focusIso:
          state.focusDay === undefined ? undefined : formatISODate(state.focusDay),
        label: options.label ?? "Calendar",
        disabled: options.disabled === true,
        readOnly: options.readOnly === true,
      };
    };

    const dayIndex = (address: { index?: number }): number =>
      typeof address.index === "number" ? address.index : 0;

    const canStepMonth = (delta: -1 | 1): boolean => {
      if (options.disabled === true) {
        return false;
      }
      const next = addMonths(shownMonth(options, state), delta);
      if (delta < 0 && options.min !== undefined) {
        return compare(next, startOfMonth(options.min)) >= 0;
      }
      if (delta > 0 && options.max !== undefined) {
        return compare(next, startOfMonth(options.max)) <= 0;
      }
      return true;
    };

    return {
      // Without a header the grid is the component's element; with one it is the
      // grid inside the frame. The tag is the same either way, so the adapter can
      // place it in both shapes.
      root: {
        tag: "div",
        role: "grid",
        selects: (current, currentOptions) => [
          shownMonth(currentOptions, current),
          current.focusDay,
          currentOptions.selected,
          currentOptions.disabled,
          currentOptions.readOnly,
          currentOptions.label,
        ],
        state: gridState,
        attrs: (): Record<string, AttrValue> => {
          const current = gridState();
          return {
            role: "grid",
            "data-part": "grid",
            "data-slot": "calendar-grid",
            "aria-label": current.label,
            // `aria-readonly` is the grid's own state; `aria-disabled` covers the
            // control being off. Both are stated because a reader announces them
            // differently, and the stylesheet keys its dimming on the data twins.
            "aria-disabled": current.disabled ? "true" : undefined,
            "aria-readonly": current.readOnly ? "true" : undefined,
            "data-disabled": current.disabled ? "" : undefined,
            "data-readonly": current.readOnly ? "" : undefined,
          };
        },
        bind: bindCalendarRoot,
        on: (_current, _options, ctx) => ({
          keydown: (event) => {
            const key = inputKey(event);
            const target = (event as { target?: unknown }).target;
            const modifiers = {
              shiftKey: (event as { shiftKey?: unknown }).shiftKey === true,
              rtl: typeof Element !== "undefined" && target instanceof Element && isRtl(target),
            };
            if (key !== undefined && ctx.api.handleKey(key, modifiers)) {
              preventInputDefault(event);
            }
          },
        }),
      },
      frame: {
        tag: "div",
        when: () => headerOn,
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "calendar" }),
      },
      header: {
        tag: "div",
        when: () => headerOn,
        attrs: (): Record<string, AttrValue> => ({ "data-calendar-header": "" }),
      },
      previous: {
        tag: "button",
        when: () => headerOn,
        selects: (current, currentOptions) => [
          shownMonth(currentOptions, current),
          currentOptions.disabled,
          currentOptions.min,
          currentOptions.max,
        ],
        state: () => ({ disabled: !canStepMonth(-1) }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "aria-label": "Previous month",
          "data-part": "previous",
          "data-slot": "calendar-previous",
          disabled: !canStepMonth(-1) ? true : undefined,
        }),
        on: (_current, _options, ctx) => ({
          click: () => {
            if (!canStepMonth(-1)) {
              return;
            }
            ctx.api.pickMonth(addMonths(ctx.api.month(), -1));
          },
        }),
      },
      next: {
        tag: "button",
        when: () => headerOn,
        selects: (current, currentOptions) => [
          shownMonth(currentOptions, current),
          currentOptions.disabled,
          currentOptions.min,
          currentOptions.max,
        ],
        state: () => ({ disabled: !canStepMonth(1) }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "aria-label": "Next month",
          "data-part": "next",
          "data-slot": "calendar-next",
          disabled: !canStepMonth(1) ? true : undefined,
        }),
        on: (_current, _options, ctx) => ({
          click: () => {
            if (!canStepMonth(1)) {
              return;
            }
            ctx.api.pickMonth(addMonths(ctx.api.month(), 1));
          },
        }),
      },
      heading: {
        tag: "h2",
        when: () => headerOn,
        state: () => ({ text: gridState().heading }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "heading",
          "data-slot": "calendar-heading",
        }),
      },
      month: {
        tag: "select",
        when: () => headerOn,
        state: () => {
          const current = gridState();
          return { value: current.monthIndex, label: current.heading };
        },
        attrs: (): Record<string, AttrValue> => ({
          "aria-label": "Month",
          "data-part": "month",
          "data-slot": "calendar-month-select",
          value: String(gridState().monthIndex),
        }),
        on: (_current, _options, ctx) => ({
          change: (event) => {
            // The listener is on the select, so the target is the select. Read it
            // by shape rather than by `instanceof`: core is DOM-free and a server
            // render has no `HTMLSelectElement` at all.
            const value = (event.target as { value?: unknown } | null)?.value;
            if (value === undefined) {
              return;
            }
            const shown = ctx.api.month();
            ctx.api.pickMonth({ year: shown.year, month: Number(value), day: 1 });
          },
        }),
      },
      year: {
        tag: "select",
        when: () => headerOn,
        state: () => {
          const current = gridState();
          return { value: current.year, label: String(current.year) };
        },
        attrs: (): Record<string, AttrValue> => ({
          "aria-label": "Year",
          "data-part": "year",
          "data-slot": "calendar-year-select",
          value: String(gridState().year),
        }),
        on: (_current, _options, ctx) => ({
          change: (event) => {
            const value = (event.target as { value?: unknown } | null)?.value;
            if (value === undefined) {
              return;
            }
            const shown = ctx.api.month();
            ctx.api.pickMonth({ year: Number(value), month: shown.month, day: 1 });
          },
        }),
      },
      weekdays: {
        tag: "div",
        role: "row",
        attrs: (): Record<string, AttrValue> => ({
          role: "row",
          "data-slot": "calendar-weekdays",
        }),
      },
      weekday: {
        tag: "div",
        role: "columnheader",
        state: (_current, optionsAtRead, address) => ({
          name: weekdayNames(
            optionsAtRead.locale ?? "en-US",
            asWeekday(optionsAtRead.weekStartsOn ?? 0),
          )[dayIndex(address)] ?? "",
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const index = dayIndex(address);
          return {
            role: "columnheader",
            "data-slot": "calendar-weekday",
            "data-weekday": index,
          };
        },
      },
      week: {
        tag: "div",
        role: "row",
        state: (_current, _options, address) => ({
          index: dayIndex(address),
        }),
        attrs: (): Record<string, AttrValue> => ({
          role: "row",
          "data-slot": "calendar-week",
        }),
      },
      day: {
        tag: "div",
        role: "gridcell",
        selects: (current, currentOptions, address) => {
          const grid = gridOf(currentOptions, current);
          const index = dayIndex(address);
          const cell = grid.weeks.flat()[index];
          return [
            cell === undefined ? undefined : formatISODate(cell.date),
            tabStopIndex(currentOptions, current, grid) === index,
            currentOptions.selected === undefined ? undefined : formatISODate(currentOptions.selected),
            currentOptions.disabled === true,
          ];
        },
        state: (current, optionsAtRead, address): CalendarDayPartState | Record<string, unknown> => {
          const cells = gridOf(optionsAtRead, current).weeks.flat();
          const index = dayIndex(address);
          const cell = cells[index];
          if (cell === undefined) {
            return {};
          }
          const iso = formatISODate(cell.date);
          const tabStop = tabStopIndex(optionsAtRead, current, gridOf(optionsAtRead, current));
          return {
            date: { ...cell.date },
            iso,
            day: cell.date.day,
            outside: !cell.inMonth,
            today: iso === todayIso,
            selected: iso === selectedIso,
            disabled: isDisabledAt(optionsAtRead, cell.date),
            focused: tabStop !== -1 && index === tabStop,
            tabStop: tabStop !== -1 && index === tabStop,
          };
        },
        attrs: (current, optionsAtRead, address): Record<string, AttrValue> => {
          const grid = gridOf(optionsAtRead, current);
          const cells = grid.weeks.flat();
          const days = cells.map((cell) => cell.date);
          const index = dayIndex(address);
          const cell = cells[index];
          const date = days[index];
          if (cell === undefined || date === undefined) {
            return {};
          }
          const iso = formatISODate(date);
          const blocked = isDisabledAt(optionsAtRead, date);
          const tabStop = tabStopIndex(optionsAtRead, current, grid);
          return {
            role: "gridcell",
            "data-part": "day",
            "data-slot": "calendar-day",
            "data-date": iso,
            "aria-label": dayLabel(date, optionsAtRead.locale ?? "en-US"),
            "data-outside": cell.inMonth ? undefined : "",
            "data-today": iso === todayIso ? "" : undefined,
            "data-selected": iso === selectedIso ? "" : undefined,
            "data-disabled": blocked ? "" : undefined,
            "aria-selected": iso === selectedIso ? "true" : undefined,
            "aria-disabled": blocked ? "true" : undefined,
            // aria-current is what makes a screen reader say "today"; the data
            // attribute is for styling, this is for people.
            "aria-current": iso === todayIso ? "date" : undefined,
            // A disabled calendar has no tab stop at all; a read-only one keeps
            // the roving stop so the grid stays reachable by keyboard.
            tabindex: optionsAtRead.disabled === true
              ? -1
              : index === tabStop
                ? 0
                : -1,
          };
        },
        on: (_current, _options, ctx, address) => ({
          // A press on a blocked day leaves focus on the day that had it.
          mousedown: (event) => {
            const date = ctx.api.days()[dayIndex(address)];
            if (date !== undefined && ctx.api.isDisabled(date)) {
              preventInputDefault(event);
            }
          },
          // Focus that lands on a day some other way, a press or a script, moves the tab stop there.
          focus: () => {
            const date = ctx.api.days()[dayIndex(address)];
            const current = ctx.api.focusedDate();
            if (date !== undefined && compare(date, current) !== 0 && !ctx.api.isDisabled(date)) {
              ctx.api.moveTo(date);
            }
          },
          click: () => {
            const date = ctx.api.days()[dayIndex(address)];
            if (date !== undefined) {
              ctx.api.select({ ...date });
            }
          },
        }),
      },
    };
  },
  agent: {
    actions: {
      select: { args: { date: "date" } },
      pickMonth: { args: { target: "date" } },
    },
  },
});
