// A month calendar: a grid of days with one roving tabindex and no clock.
//
// The component owns exactly one thing — which day carries focus — because
// everything else belongs to the host: `month`, `selected` and `today` arrive as
// props and a choice leaves through `onSelect`. A calendar that kept its own
// month would hold a second copy of the host's state, and the copies would
// disagree the first time the host drove the month from outside.
//
// Every date decision comes from @ui-kit/date: the rows, their edges and the
// weekday names. Nothing here reads a clock, so a month renders the same in a
// test, on a server and in a browser; `today` is an input like any other.
//
// Disabled days are unreachable, not merely unpickable: the movement helpers
// skip them in the direction the key points, the roving tab stop never lands on
// one, and a month in which every day is blocked has no tab stop at all. A focus
// ring on a cell that cannot be chosen is a dead end a screen reader has no way
// to explain.
//
// @stable — follows semver.

import {
  addDays,
  addMonths,
  compare,
  endOfMonth,
  endOfWeek,
  formatISODate,
  generateMonthGrid,
  startOfMonth,
  startOfWeek,
  weekdayNames,
} from "@ui-kit/date";
import type { CivilDate, MonthGridCell, Weekday } from "@ui-kit/date";
import { defineComponent, prop } from "../component";
import { createGridFocus } from "../engines/grid";
import type { Description } from "../render";

/**
 * The fallback for the `today` prop.
 *
 * A component that read the clock would render differently in a test, on a
 * server and in the browser a millisecond later. Hosts pass their own `today`
 * (from `fromDate(new Date())` or from their data); this constant is only what
 * happens when they do not. The epoch makes a missing `today` obvious in a
 * rendered month instead of quietly highlighting the current one.
 */
export const DEFAULT_TODAY: CivilDate = { year: 1970, month: 1, day: 1 };

/** The days a month view shows, together with the edges focus may not leave. */
export interface CalendarGrid {
  /** The month the grid represents. */
  readonly month: CivilDate;
  /** Weeks, each aligned to the caller's first column. */
  readonly weeks: readonly (readonly MonthGridCell[])[];
  /** First visible day, and the earliest day focus can reach. */
  readonly first: CivilDate;
  /** Last visible day, and the latest day focus can reach. */
  readonly last: CivilDate;
}

/** Input for `calendarGrid`; defaults are declared once, below. */
export interface CalendarGridOptions {
  /** Any day of the month to show; the day itself is ignored. */
  readonly month: CivilDate;
  /** First column of the grid. */
  readonly weekStartsOn: Weekday;
  /** Whether adjacent months' days are shown. Defaults to true. */
  readonly showOutsideDays?: boolean;
}

const GRID_DEFAULTS = { showOutsideDays: true } as const;

/**
 * Builds the visible grid and its focusable edges.
 *
 * The edges come from the month rather than from the returned rows: the date
 * package clips outside days on request, and deriving first/last from a clipped
 * array would need a guard for a grid that is never empty. Month edges also
 * make the bounds independent of how the rows happened to be packed.
 */
export function calendarGrid(options: CalendarGridOptions): CalendarGrid {
  const showOutsideDays = options.showOutsideDays ?? GRID_DEFAULTS.showOutsideDays;
  const monthStart = startOfMonth(options.month);
  const monthEnd = endOfMonth(options.month);
  return {
    month: options.month,
    weeks: generateMonthGrid({
      month: options.month,
      weekStartsOn: options.weekStartsOn,
      showOutsideDays,
    }),
    first: showOutsideDays ? startOfWeek(monthStart, options.weekStartsOn) : monthStart,
    last: showOutsideDays ? endOfWeek(monthEnd, options.weekStartsOn) : monthEnd,
  };
}

/** The edges focus may not leave, and the column alignment Home/End use. */
export interface FocusBounds {
  readonly first: CivilDate;
  readonly last: CivilDate;
  readonly weekStartsOn: Weekday;
  /** Days the host blocks; movement never lands on one. */
  readonly isDateDisabled?: (date: CivilDate) => boolean;
}

/**
 * The day a key moves focus to, or undefined for a key this component ignores.
 *
 * Movement is clamped to the visible grid rather than wrapping: a wrap would
 * jump to another month without the host changing `month`, and a focus ring
 * that teleports to the opposite edge is disorienting. PageUp/PageDown are
 * month-sized moves inside the same clamp — the host owns the month, so the
 * component cannot page on its own; it moves focus as far as the current grid
 * allows and leaves the paging decision to the host.
 *
 * A disabled day is skipped by continuing in the direction the key moves, and
 * only that direction: running out of grid before an enabled day means the key
 * is ignored (undefined) rather than jumping behind the user's back.
 *
 * The component's movement runs on the grid engine, which owns the tab stop and
 * the actual step; this function stays the exact date answer for a key. The
 * component asks it in one place — a move the engine reports as blocked, where
 * a clamp at the grid's edge still lands on the current day — so the clamp is
 * not written twice.
 */
export function moveFocus(
  date: CivilDate,
  key: string,
  bounds: FocusBounds,
): CivilDate | undefined {
  const weekStart = startOfWeek(date, bounds.weekStartsOn);
  let next: CivilDate;
  /** Which way the key points, so a blocked landing can keep going. */
  let step: number;
  switch (key) {
    case "ArrowLeft":
      next = addDays(date, -1);
      step = -1;
      break;
    case "ArrowRight":
      next = addDays(date, 1);
      step = 1;
      break;
    case "ArrowUp":
      next = addDays(date, -7);
      step = -1;
      break;
    case "ArrowDown":
      next = addDays(date, 7);
      step = 1;
      break;
    case "Home":
      next = weekStart;
      step = 1;
      break;
    case "End":
      next = addDays(weekStart, 6);
      step = -1;
      break;
    case "PageUp":
      next = addMonths(date, -1);
      step = -1;
      break;
    case "PageDown":
      next = addMonths(date, 1);
      step = 1;
      break;
    default:
      return undefined;
  }
  let target = next;
  if (compare(target, bounds.first) < 0) {
    target = bounds.first;
  } else if (compare(target, bounds.last) > 0) {
    target = bounds.last;
  }
  const disabled = (day: CivilDate): boolean => bounds.isDateDisabled?.(day) === true;
  while (disabled(target)) {
    const candidate = addDays(target, step);
    if (compare(candidate, bounds.first) < 0 || compare(candidate, bounds.last) > 0) {
      return undefined;
    }
    target = candidate;
  }
  return target;
}

/** What `resolveFocus` may fall back to, in priority order. */
export interface FocusResolveOptions {
  /** The day the user last moved to, if they have moved at all. */
  readonly focus: CivilDate | undefined;
  /** The host's selection. */
  readonly selected: CivilDate | undefined;
  /** The host's today. */
  readonly today: CivilDate;
  /** Days the host blocks; a candidate that is blocked is passed over. */
  readonly isDateDisabled?: (date: CivilDate) => boolean;
}

/**
 * Which day has the roving tabindex.
 *
 * The order is deliberate. A day the user moved to only wins while it is still
 * on screen, so a month change from outside lands somewhere sensible instead of
 * leaving the tab stop on a date nobody can see. Then the host's selection,
 * then today, then the first of the month — "first of the month" rather than
 * "first cell" so the initial focus is never a day of the previous month.
 *
 * A candidate the host has blocked is passed over for the next one, and when
 * every candidate is blocked the first enabled day of the month (then of the
 * grid) wins the tab stop. A fully blocked month has nothing to offer: the
 * caller renders no tab stop at all rather than one that goes nowhere.
 */
export function resolveFocus(grid: CalendarGrid, options: FocusResolveOptions): CivilDate {
  const disabled = (date: CivilDate): boolean => options.isDateDisabled?.(date) === true;
  const candidates = [options.focus, options.selected, options.today];
  for (const candidate of candidates) {
    if (candidate !== undefined && isVisible(grid, candidate) && !disabled(candidate)) {
      return candidate;
    }
  }
  const monthStart = startOfMonth(grid.month);
  return (
    firstEnabledFrom(grid, monthStart, disabled) ??
    firstEnabledFrom(grid, grid.first, disabled) ??
    monthStart
  );
}

/** The first enabled day at or after `from` that the grid renders. */
function firstEnabledFrom(
  grid: CalendarGrid,
  from: CivilDate,
  disabled: (date: CivilDate) => boolean,
): CivilDate | undefined {
  let cursor = from;
  while (compare(cursor, grid.last) <= 0) {
    if (!disabled(cursor)) {
      return cursor;
    }
    cursor = addDays(cursor, 1);
  }
  return undefined;
}

/** Whether a day is one of the rendered cells. */
function isVisible(grid: CalendarGrid, date: CivilDate): boolean {
  return compare(date, grid.first) >= 0 && compare(date, grid.last) <= 0;
}

/**
 * Wraps any number into the 0..6 weekday the date package expects.
 *
 * `weekStartsOn` is a number prop, so hosts can hand it 7, -1 or a fractional
 * value; wrapping is what a calendar's first column should do with them, and it
 * beats throwing from a render over a one-off off-by-one.
 */
function asWeekday(value: number): Weekday {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return (((Math.trunc(value) % 7) + 7) % 7) as Weekday;
}

// One formatter per locale: a header renders a heading and twelve month names,
// and constructing Intl objects inside view() would do that on every patch.
const headingFormatters = new Map<string, Intl.DateTimeFormat | null>();
const monthFormatters = new Map<string, Intl.DateTimeFormat | null>();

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

/** A month's name alone, for the month select. */
function monthName(month: number, locale: string): string {
  const formatter = formatterFor(monthFormatters, locale, { month: "long", timeZone: "UTC" });
  if (formatter === null) {
    return String(month);
  }
  return formatter.format(new Date(Date.UTC(2024, month - 1, 1)));
}

// Written apart from `defineComponent` so the setup below can name the props
// type without the definition referencing itself.
const calendarProps = {
  /** The month to show. Defaults to the month of `today`. */
  month: prop.data<CivilDate>(),
  /** What the calendar marks as today; never read from the clock. */
  today: prop.data<CivilDate>(DEFAULT_TODAY),
  /** First column of the grid, 0 (Sunday) through 6 (Saturday). */
  weekStartsOn: prop.number(0),
  /** Whether the first and last rows include days of adjacent months. */
  showOutsideDays: prop.boolean(true),
  /** The host's choice; reported on, never changed here. */
  selected: prop.data<CivilDate>(),
  /** Called for every day so a host can block dates. */
  isDateDisabled: prop.fn<(date: CivilDate) => boolean>(),
  /** BCP 47 tag used for the weekday names, the heading and the month names. */
  locale: prop.text("en-US"),
  /** Renders the reference's calendar frame: the `calendar` wrapper with a
   * heading and month/year selects above the grid. The reference's heading and
   * selects are parts its host composes, so they are an opt-in here too. */
  header: prop.boolean(false),
  /** Earliest day people may pick; also bounds the month/year selects. */
  min: prop.data<CivilDate>(),
  /** Latest day people may pick; also bounds the month/year selects. */
  max: prop.data<CivilDate>(),
  /** Reports a month the heading's selects ask for. When `month` is controlled
   * the host decides whether the grid follows; otherwise the calendar shows
   * the picked month itself. */
  onMonthChange: prop.fn<(month: CivilDate) => void>(),
  /** Accessible name of the grid. */
  label: prop.text("Calendar"),
  /** Reports a chosen day. The host owns the state that follows. */
  onSelect: prop.fn<(date: CivilDate) => void>(),
};

export const calendar = defineComponent({
  name: "calendar",
  props: calendarProps,
  setup({ props, scope, signal }) {
    // The only state the calendar owns: the day the user moved to, and the
    // month the header's selects picked when the host does not control it.
    const focusDay = signal<CivilDate | undefined>(undefined);
    const internalMonth = signal<CivilDate>(
      startOfMonth(props.peek().month ?? props.peek().today ?? DEFAULT_TODAY),
    );

    /** The month in effect: the host's when `month` is controlled. */
    const shownMonth = (): CivilDate =>
      startOfMonth(props.peek().month ?? internalMonth.peek());

    let monthSelect: HTMLSelectElement | undefined;
    let yearSelect: HTMLSelectElement | undefined;

    // One element per rendered day. Keyboard movement runs before the flush
    // that rewrites tabindex, so the handler needs the cell element now rather
    // than after the patch; refs keep this map current as rows are created and
    // removed.
    const cellElements = new Map<string, HTMLElement>();

    const grid = scope.computed(() => {
      const p = props();
      return calendarGrid({
        month: shownMonth(),
        weekStartsOn: asWeekday(p.weekStartsOn),
        showOutsideDays: p.showOutsideDays,
      });
    });

    /**
     * The rendered days in reading order.
     *
     * The engine is a row/column model and a calendar is a week grid, so the
     * calendar is handed to it as what its keys actually move through: one
     * column of days. A day step is then one row, a week step a page of seven,
     * and a month step a page the date package measures. The alternative — a
     * seven-column grid — cannot express a day crossing a week row or a page
     * that is a month rather than ten rows.
     */
    const days = scope.computed<readonly CivilDate[]>(() =>
      grid().weeks.flat().map((cell) => cell.date),
    );

    /** The day at an engine row; rows the engine reads are rows it validated. */
    const dayAt = (row: number): CivilDate => days()[row]!;

    /** Where a day sits in the rendered calendar, or -1 when it is not shown. */
    const indexOfDay = (date: CivilDate): number => {
      const rendered = days();
      for (let index = 0; index < rendered.length; index += 1) {
        if (compare(rendered[index]!, date) === 0) return index;
      }
      return -1;
    };

    const isDisabled = (date: CivilDate): boolean => {
      const p = props.peek();
      if (p.min !== undefined && compare(date, p.min) < 0) {
        return true;
      }
      if (p.max !== undefined && compare(date, p.max) > 0) {
        return true;
      }
      return p.isDateDisabled?.(date) === true;
    };

    /**
     * How many days the next PageUp/PageDown moves. Every move measures its own
     * page from the date before asking the engine, because a page here is one
     * month and months do not share a length.
     */
    let pageStep = 7;

    const engine = createGridFocus({
      rows: () => days().length,
      columns: () => 1,
      // The calendar clamps at the grid's edges rather than wrapping, and its
      // day order is the calendar's, not the reader's: no wrap, no RTL.
      wrap: false,
      rtl: false,
      pageRows: () => pageStep,
      isDisabled: (row) => isDisabled(dayAt(row)),
    });

    const focused = scope.computed(() => {
      const p = props();
      const g = grid();
      const fd = focusDay();
      const resolved = resolveFocus(g, {
        focus: fd,
        selected: p.selected,
        today: p.today ?? DEFAULT_TODAY,
        isDateDisabled: (date) => isDisabled(date),
      });
      // The engine owns the tab stop: resolveFocus names the day the calendar
      // shows, the engine re-validates it against the rendered cells and holds
      // its index, so the view never keeps a second copy of "which day".
      const index = indexOfDay(resolved);
      if (index !== -1) {
        engine.focus(index, 0);
      }
      return resolved;
    });

    /**
     * The engine key and page length a movement key means.
     *
     * Day and week steps are a page of one or seven rows down the flat list;
     * Home/End are week-row lookups made here, because a flat list has no week
     * row for the engine to see.
     */
    const stepFor = (
      key: string,
      date: CivilDate,
    ): { gridKey: string; rows: number } | undefined => {
      switch (key) {
        case "ArrowLeft":
          return { gridKey: "ArrowUp", rows: 1 };
        case "ArrowRight":
          return { gridKey: "ArrowDown", rows: 1 };
        case "ArrowUp":
          return { gridKey: "PageUp", rows: 7 };
        case "ArrowDown":
          return { gridKey: "PageDown", rows: 7 };
        case "PageUp":
        case "PageDown": {
          const direction = key === "PageDown" ? 1 : -1;
          const targetIndex = indexOfDay(addMonths(date, direction));
          // Off the grid entirely: a page long enough to clamp to the far edge.
          const rows =
            targetIndex === -1
              ? days().length
              : Math.abs(targetIndex - indexOfDay(date));
          return { gridKey: key, rows: Math.max(rows, 1) };
        }
        default:
          return undefined;
      }
    };

    /** The week's first or last day for Home/End, clamped into the grid. */
    const weekEdge = (date: CivilDate, key: "Home" | "End"): CivilDate => {
      const start = startOfWeek(date, asWeekday(props.peek().weekStartsOn));
      const target = key === "Home" ? start : addDays(start, 6);
      const bounds = grid();
      if (compare(target, bounds.first) < 0) return bounds.first;
      if (compare(target, bounds.last) > 0) return bounds.last;
      return target;
    };

    const moveTo = (date: CivilDate): void => {
      // A copy, so the host cannot mutate the date object the grid still holds.
      focusDay.set({ ...date });
      const element = cellElements.get(formatISODate(date));
      element?.focus();
    };

    const select = (date: CivilDate): void => {
      if (isDisabled(date)) {
        // A disabled day is not even a focus target on click: leaving the tab
        // stop where it was says "nothing happened" more clearly than moving
        // it into a cell that cannot be chosen.
        return;
      }
      const onSelect = props.peek().onSelect;
      moveTo(date);
      onSelect?.({ ...date });
    };

    /** The month a month/year select asks for, kept inside the host's bounds. */
    const pickMonth = (target: CivilDate): void => {
      const p = props.peek();
      let next = startOfMonth(target);
      if (p.min !== undefined && compare(next, startOfMonth(p.min)) < 0) {
        next = startOfMonth(p.min);
      }
      if (p.max !== undefined && compare(next, startOfMonth(p.max)) > 0) {
        next = startOfMonth(p.max);
      }
      if (p.month === undefined) {
        internalMonth.set(next);
      }
      p.onMonthChange?.(next);
    };

    return {
      api: {
        /** The day the roving tabindex is on; a month whose every day the host
         * blocks has no tab stop and reports the fallback day. */
        focusedDate(): CivilDate {
          return focused();
        },
      },
      mount() {
        // A select's `value` attribute only seeds it; once the user has picked,
        // the property is the truth, so a host-driven month change has to be
        // written back after each patch.
        scope.effect(() => {
          props();
          const month = shownMonth();
          if (monthSelect !== undefined && monthSelect.value !== String(month.month)) {
            monthSelect.value = String(month.month);
          }
          if (yearSelect !== undefined && yearSelect.value !== String(month.year)) {
            yearSelect.value = String(month.year);
          }
        });
        return () => {
          monthSelect = undefined;
          yearSelect = undefined;
        };
      },
      view() {
        const p = props();
        const shown = grid();
        // Reading the resolved day first also settles the engine on it; its
        // index is the only tab stop, and -1 means the month has nowhere to
        // stand (every day blocked), so no cell is tabbable.
        focused();
        const tabStop = engine.index();
        const cellIndexes = new Map<string, number>();
        days().forEach((day, index) => cellIndexes.set(formatISODate(day), index));
        const todayIso = formatISODate(p.today ?? DEFAULT_TODAY);
        const selectedIso = p.selected === undefined ? undefined : formatISODate(p.selected);
        const weekStartsOn = asWeekday(p.weekStartsOn);

        const dayCell = (cell: MonthGridCell): Description => {
          const iso = formatISODate(cell.date);
          const disabled = p.isDateDisabled?.(cell.date) === true;
          const selectedCell = iso === selectedIso;
          const todayCell = iso === todayIso;
          return {
            tag: "div",
            key: iso,
            attrs: {
              role: "gridcell",
              "data-slot": "calendar-day",
              "data-date": iso,
              "data-outside": cell.inMonth ? undefined : "",
              "data-today": todayCell ? "" : undefined,
              "data-selected": selectedCell ? "" : undefined,
              "data-disabled": disabled ? "" : undefined,
              "aria-selected": selectedCell ? "true" : undefined,
              "aria-disabled": disabled ? "true" : undefined,
              // aria-current is what makes a screen reader say "today"; the
              // data attribute is for styling, this is for people.
              "aria-current": todayCell ? "date" : undefined,
              tabindex: cellIndexes.get(iso) === tabStop ? 0 : -1,
            },
            on: { click: () => select({ ...cell.date }) },
            ref: (element) => {
              if (element instanceof HTMLElement) {
                cellElements.set(iso, element);
              } else {
                cellElements.delete(iso);
              }
            },
            children: [String(cell.date.day)],
          };
        };

        // The frame the reference puts around a calendar: a heading and the
        // month/year selects, then the grid. The host opts in with `header`.
        const month = shown.month;
        const year = month.year;
        const monthOptions = Array.from({ length: 12 }, (_, index) => {
          const value = index + 1;
          const optionMonth = startOfMonth({ year, month: value, day: 1 });
          const disabled =
            (p.min !== undefined && compare(optionMonth, startOfMonth(p.min)) < 0) ||
            (p.max !== undefined && compare(optionMonth, startOfMonth(p.max)) > 0);
          return {
            tag: "option",
            key: `month:${String(value)}`,
            attrs: {
              value: String(value),
              selected: value === month.month ? true : undefined,
              disabled: disabled ? true : undefined,
            },
            children: [monthName(value, p.locale)],
          };
        });
        const firstYear = p.min?.year ?? year - 10;
        const lastYear = p.max?.year ?? year + 10;
        const yearOptions: Description[] = [];
        for (let value = firstYear; value <= lastYear; value += 1) {
          yearOptions.push({
            tag: "option",
            key: `year:${String(value)}`,
            attrs: {
              value: String(value),
              selected: value === year ? true : undefined,
            },
            children: [String(value)],
          });
        }
        const header: Description = {
          tag: "div",
          attrs: { "data-calendar-header": "" },
          children: [
            {
              tag: "h2",
              attrs: { "data-part": "heading", "data-slot": "calendar-heading" },
              children: [headingText(month, p.locale)],
            },
            {
              tag: "select",
              ref: (element) => {
                monthSelect = element instanceof HTMLSelectElement ? element : undefined;
              },
              attrs: {
                "aria-label": "Month",
                "data-part": "month",
                "data-slot": "calendar-month-select",
                value: String(month.month),
              },
              on: {
                change: (event) => {
                  const target = event.target;
                  if (!(target instanceof HTMLSelectElement)) {
                    return;
                  }
                  pickMonth({ year, month: Number(target.value), day: 1 });
                },
              },
              children: monthOptions,
            },
            {
              tag: "select",
              ref: (element) => {
                yearSelect = element instanceof HTMLSelectElement ? element : undefined;
              },
              attrs: {
                "aria-label": "Year",
                "data-part": "year",
                "data-slot": "calendar-year-select",
                value: String(year),
              },
              on: {
                change: (event) => {
                  const target = event.target;
                  if (!(target instanceof HTMLSelectElement)) {
                    return;
                  }
                  pickMonth({ year: Number(target.value), month: month.month, day: 1 });
                },
              },
              children: yearOptions,
            },
          ],
        };

        const gridDescription: Description = {
          tag: "div",
          attrs: { role: "grid", "data-slot": "calendar-grid", "aria-label": p.label },
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent)) {
                return;
              }
              const key = event.key;
              if (key === "Enter" || key === " " || key === "Spacebar") {
                event.preventDefault();
                select(focused());
                return;
              }
              const current = focused();
              const currentIndex = indexOfDay(current);
              if (currentIndex === -1) {
                return;
              }
              // A click or a prop change moves the day before the flush that
              // rebuilds tabindex; placing the engine on the shown day first
              // means a key always moves from what the user sees.
              engine.focus(currentIndex, 0);

              if (key === "Home" || key === "End") {
                const landed = engine.focus(indexOfDay(weekEdge(current, key)), 0);
                if (landed === undefined) {
                  return;
                }
                event.preventDefault();
                moveTo(dayAt(landed.row));
                return;
              }

              const step = stepFor(key, current);
              if (step === undefined) {
                return;
              }
              pageStep = step.rows;
              const landed = engine.move(step.gridKey);
              if (landed === undefined) {
                // The engine does not name a cell for a blocked move. At the
                // grid's edge the calendar's documented clamp lands on the
                // current day (the closest day in that direction), and focusing
                // it is also how a key brings focus into the grid at all. A
                // blocked run of disabled days gives no date: the key stays
                // unhandled so the page behind it can respond.
                const bounds = grid();
                const clamped = moveFocus(current, key, {
                  first: bounds.first,
                  last: bounds.last,
                  weekStartsOn: asWeekday(props.peek().weekStartsOn),
                  isDateDisabled: (day) => isDisabled(day),
                });
                if (clamped === undefined) {
                  return;
                }
                event.preventDefault();
                moveTo(clamped);
                return;
              }
              event.preventDefault();
              moveTo(dayAt(landed.row));
            },
          },
          children: [
            {
              tag: "div",
              attrs: { role: "row", "data-slot": "calendar-weekdays" },
              children: weekdayNames(p.locale, weekStartsOn).map((name, index) => ({
                tag: "div",
                attrs: { role: "columnheader", "data-slot": "calendar-weekday", "data-weekday": index },
                children: [name],
              })),
            },
            ...shown.weeks.map((week) => ({
              tag: "div",
              attrs: { role: "row", "data-slot": "calendar-week" },
              // Keyed by the week's first day so a month change keeps the rows
              // that overlap and only creates the ones that are new.
              key: `week:${formatISODate(week[0]?.date ?? shown.first)}`,
              children: week.map(dayCell),
            })),
          ],
        };

        // With a header the calendar needs a frame around the grid; without
        // one the grid stays the component's element, as it always was.
        return p.header
          ? {
              tag: "div",
              attrs: { "data-slot": "calendar" },
              children: [header, gridDescription],
            }
          : gridDescription;
      },
    };
  },
});
