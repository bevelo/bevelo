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
 */
export function moveFocus(
  date: CivilDate,
  key: string,
  bounds: FocusBounds,
): CivilDate | undefined {
  const weekStart = startOfWeek(date, bounds.weekStartsOn);
  let next: CivilDate;
  switch (key) {
    case "ArrowLeft":
      next = addDays(date, -1);
      break;
    case "ArrowRight":
      next = addDays(date, 1);
      break;
    case "ArrowUp":
      next = addDays(date, -7);
      break;
    case "ArrowDown":
      next = addDays(date, 7);
      break;
    case "Home":
      next = weekStart;
      break;
    case "End":
      next = addDays(weekStart, 6);
      break;
    case "PageUp":
      next = addMonths(date, -1);
      break;
    case "PageDown":
      next = addMonths(date, 1);
      break;
    default:
      return undefined;
  }
  if (compare(next, bounds.first) < 0) {
    return bounds.first;
  }
  if (compare(next, bounds.last) > 0) {
    return bounds.last;
  }
  return next;
}

/** What `resolveFocus` may fall back to, in priority order. */
export interface FocusResolveOptions {
  /** The day the user last moved to, if they have moved at all. */
  readonly focus: CivilDate | undefined;
  /** The host's selection. */
  readonly selected: CivilDate | undefined;
  /** The host's today. */
  readonly today: CivilDate;
}

/**
 * Which day has the roving tabindex.
 *
 * The order is deliberate. A day the user moved to only wins while it is still
 * on screen, so a month change from outside lands somewhere sensible instead of
 * leaving the tab stop on a date nobody can see. Then the host's selection,
 * then today, then the first of the month — "first of the month" rather than
 * "first cell" so the initial focus is never a day of the previous month.
 */
export function resolveFocus(grid: CalendarGrid, options: FocusResolveOptions): CivilDate {
  const candidates = [options.focus, options.selected, options.today];
  for (const candidate of candidates) {
    if (candidate !== undefined && isVisible(grid, candidate)) {
      return candidate;
    }
  }
  return startOfMonth(grid.month);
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
  /** BCP 47 tag used for the weekday names. */
  locale: prop.text("en-US"),
  /** Accessible name of the grid. */
  label: prop.text("Calendar"),
  /** Reports a chosen day. The host owns the state that follows. */
  onSelect: prop.fn<(date: CivilDate) => void>(),
};

export const calendar = defineComponent({
  name: "calendar",
  props: calendarProps,
  setup({ props, scope, signal }) {
    // The only state the calendar owns: the day the user moved to. Everything
    // else (month, selection, today) is read from props on every render.
    const focusDay = signal<CivilDate | undefined>(undefined);

    // One element per rendered day. Keyboard movement runs before the flush
    // that rewrites tabindex, so the handler needs the cell element now rather
    // than after the patch; refs keep this map current as rows are created and
    // removed.
    const cellElements = new Map<string, HTMLElement>();

    const grid = scope.computed(() => {
      const p = props();
      return calendarGrid({
        month: p.month ?? p.today ?? DEFAULT_TODAY,
        weekStartsOn: asWeekday(p.weekStartsOn),
        showOutsideDays: p.showOutsideDays,
      });
    });

    const focused = scope.computed(() => {
      const p = props();
      const g = grid();
      const fd = focusDay();
      const resolved = resolveFocus(g, {
        focus: fd,
        selected: p.selected,
        today: p.today ?? DEFAULT_TODAY,
      });
      return resolved;
    });

    const isDisabled = (date: CivilDate): boolean =>
      props.peek().isDateDisabled?.(date) === true;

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

    return {
      api: {
        /** The day the roving tabindex is currently on. */
        focusedDate(): CivilDate {
          return focused();
        },
      },
      view() {
        const p = props();
        const shown = grid();
        const focusedIso = formatISODate(focused());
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
              tabindex: iso === focusedIso ? 0 : -1,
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

        return {
          tag: "div",
          attrs: { role: "grid", "aria-label": p.label },
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent)) {
                return;
              }
              if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
                event.preventDefault();
                select(focused());
                return;
              }
              const bounds = grid();
              const current = focused();
              const target = moveFocus(current, event.key, {
                first: bounds.first,
                last: bounds.last,
                weekStartsOn: asWeekday(props.peek().weekStartsOn),
              });
              if (target === undefined) {
                return;
              }
              event.preventDefault();
              moveTo(target);
            },
          },
          children: [
            {
              tag: "div",
              attrs: { role: "row" },
              children: weekdayNames(p.locale, weekStartsOn).map((name, index) => ({
                tag: "div",
                attrs: { role: "columnheader", "data-weekday": index },
                children: [name],
              })),
            },
            ...shown.weeks.map((week) => ({
              tag: "div",
              attrs: { role: "row" },
              // Keyed by the week's first day so a month change keeps the rows
              // that overlap and only creates the ones that are new.
              key: `week:${formatISODate(week[0]?.date ?? shown.first)}`,
              children: week.map(dayCell),
            })),
          ],
        };
      },
    };
  },
});
