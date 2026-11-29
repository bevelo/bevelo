// The Solid adapter for the calendar primitive.
//
// The primitive owns the month, the roving tab stop, the keyboard grammar and
// every day attribute; Solid owns the elements and the one DOM fact the kernel
// cannot hold — moving focus to the cell the tab stop moved to.
//
// Reactivity is arranged so a focus move never rebuilds the grid: the week
// structure is memoised on a key of (shown month, weekStartsOn, showOutsideDays,
// fixedWeeks) and returns the previous array when only focus changed, so Solid's
// `<Index>` updates cells in place. A cell's day number is a reactive expression
// over the part's state, not text frozen at creation.
//
// The header's selects set their value through a ref effect: a `<select>`'s value
// property only sticks once its options exist, and the legacy component patched
// it after every change for the same reason.
//
// @stable — follows semver.

import { Index, createEffect, createMemo, splitProps } from "solid-js";
import type { Accessor, JSX } from "solid-js";
import { calendarPrimitive } from "@ui-kit/core";
import type {
  CalendarPartState,
  PrimitiveCalendarApi,
  PrimitiveCalendarOptions,
  PrimitiveCalendarState,
} from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

/**
 * A civil date. `@ui-kit/date` is not a Solid dependency, so the wrapper names the
 * shape structurally; a host's `CivilDate` from that package is the same type.
 */
interface CalendarDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** One cell of a month grid, as the primitive's `grid()` reports it. */
interface CalendarCell {
  readonly date: CalendarDate;
  readonly inMonth: boolean;
}

/** The props `Calendar` takes — the React wrapper's, in Solid's spelling. */
export type CalendarProps = {
  month?: CalendarDate | undefined;
  defaultMonth?: CalendarDate | undefined;
  today?: CalendarDate | undefined;
  weekStartsOn?: number | undefined;
  showOutsideDays?: boolean | undefined;
  fixedWeeks?: boolean | undefined;
  selected?: CalendarDate | undefined;
  isDateDisabled?: ((date: CalendarDate) => boolean) | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  locale?: string | undefined;
  /** Renders the frame with the heading and the month/year selects. Read at
   * setup: the shape of the returned tree is fixed, as the switch's is. */
  header?: boolean | undefined;
  min?: CalendarDate | undefined;
  max?: CalendarDate | undefined;
  onMonthChange?: ((month: CalendarDate) => void) | undefined;
  label?: string | undefined;
  onSelect?: ((date: CalendarDate) => void) | undefined;
  id?: string | undefined;
  class?: string | undefined;
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<CalendarPartState> | undefined;
  /** The grid (or frame) element. */
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "month",
  "defaultMonth",
  "today",
  "weekStartsOn",
  "showOutsideDays",
  "fixedWeeks",
  "selected",
  "isDateDisabled",
  "disabled",
  "readOnly",
  "locale",
  "header",
  "min",
  "max",
  "onMonthChange",
  "label",
  "onSelect",
  "render",
  "ref",
] as const;

type LooseHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/**
 * A reactive text node: Solid re-runs the read, unlike a plain function child.
 *
 * The cast is the one place Solid's types and its runtime disagree: `insert`
 * treats a function child as an effect (and re-runs it), while `children` is typed
 * as `Element`, which a function is not.
 */
function reactiveText(read: () => string): JSX.Element {
  return <>{((): JSX.Element => read()) as unknown as JSX.Element}</>;
}

/** One day cell, addressed by its flat position in the grid. */
function CalendarDayCell(props: {
  readonly handle: LooseHandle;
  readonly index: Accessor<number>;
  readonly date: Accessor<CalendarDate>;
}): JSX.Element {
  const content = (): JSX.Element => reactiveText(() => String(props.date().day));
  return usePart(
    props.handle,
    "day",
    () => ({ children: content }),
    undefined,
    {
      get index() {
        return props.index();
      },
    },
  );
}

/** One week row; its cells are keyed by position so a focus move reuses them. */
function CalendarWeekRow(props: {
  readonly handle: LooseHandle;
  readonly index: number;
  readonly week: Accessor<readonly CalendarCell[]>;
  readonly offset: Accessor<number>;
}): JSX.Element {
  const content = (): JSX.Element => (
    <Index each={props.week()}>
      {(cell, position) => (
        <CalendarDayCell
          handle={props.handle}
          index={() => props.offset() + position}
          date={() => cell().date}
        />
      )}
    </Index>
  );
  return usePart(
    props.handle,
    "week",
    () => ({ children: content }),
    undefined,
    {
      get index() {
        return props.index;
      },
    },
  );
}

/** One weekday header cell; the name comes from the part's state. */
function CalendarWeekday(props: {
  readonly handle: LooseHandle;
  readonly index: number;
}): JSX.Element {
  const name = (): string => {
    const part = props.handle.part("weekday", { index: props.index });
    return ((part?.state as { name?: string } | undefined)?.name) ?? "";
  };
  const content = (): JSX.Element => reactiveText(name);
  return usePart(props.handle, "weekday", () => ({ children: content }), undefined, {
    index: props.index,
  });
}

/** The weekday header row: always seven columns. */
function CalendarWeekdays(props: { readonly handle: LooseHandle }): JSX.Element {
  const content = (): JSX.Element => (
    <>
      <Index each={[0, 1, 2, 3, 4, 5, 6]}>
        {(_, position) => <CalendarWeekday handle={props.handle} index={position} />}
      </Index>
    </>
  );
  return usePart(props.handle, "weekdays", () => ({ children: content }));
}

export function Calendar(props: CalendarProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const options = (): Partial<PrimitiveCalendarOptions> => ({
    ...(local.month === undefined ? {} : { month: local.month }),
    ...(local.defaultMonth === undefined ? {} : { defaultMonth: local.defaultMonth }),
    ...(local.today === undefined ? {} : { today: local.today }),
    ...(local.weekStartsOn === undefined ? {} : { weekStartsOn: local.weekStartsOn }),
    ...(local.showOutsideDays === undefined ? {} : { showOutsideDays: local.showOutsideDays }),
    ...(local.fixedWeeks === undefined ? {} : { fixedWeeks: local.fixedWeeks }),
    ...(local.selected === undefined ? {} : { selected: local.selected }),
    ...(local.isDateDisabled === undefined ? {} : { isDateDisabled: local.isDateDisabled }),
    ...(local.min === undefined ? {} : { min: local.min }),
    ...(local.max === undefined ? {} : { max: local.max }),
    ...(local.onMonthChange === undefined ? {} : { onMonthChange: local.onMonthChange }),
    ...(local.onSelect === undefined ? {} : { onSelect: local.onSelect }),
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    header: local.header === true,
    label: local.label ?? "Calendar",
    locale: local.locale ?? "en-US",
  });

  const handle = usePrimitive(calendarPrimitive, options);
  const api = handle.api as unknown as PrimitiveCalendarApi;

  let grid: HTMLElement | undefined;
  const hostRef = local.ref as
    | ((node: HTMLElement | null) => void)
    | { current: HTMLElement | null }
    | null
    | undefined;
  const setGrid = (node: HTMLElement | null): void => {
    grid = node ?? undefined;
    if (typeof hostRef === "function") {
      hostRef(node);
    } else if (hostRef !== null && hostRef !== undefined && typeof hostRef === "object") {
      hostRef.current = node;
    }
  };

  // The structure, not the state: a new array only when the month (or a
  // structural option) changes, so `<Index>` keeps every cell across a focus move.
  let lastKey: string | undefined;
  let lastWeeks: readonly (readonly CalendarCell[])[] = [];
  const weeks = createMemo(() => {
    handle.revision();
    const current = handle.instance.get() as unknown as PrimitiveCalendarState;
    const shown = options().month ?? current.internalMonth;
    const key =
      String(shown.year) +
      "-" +
      String(shown.month) +
      "|" +
      String(options().weekStartsOn ?? 0) +
      "|" +
      (options().showOutsideDays === false ? "0" : "1") +
      "|" +
      (options().fixedWeeks === true ? "1" : "0");
    if (key !== lastKey) {
      lastKey = key;
      lastWeeks = api.grid().weeks;
    }
    return lastWeeks;
  });

  const offsets = (): number[] => {
    const out: number[] = [];
    let total = 0;
    for (const week of weeks()) {
      out.push(total);
      total += week.length;
    }
    return out;
  };

  const gridContent = (): JSX.Element => (
    <>
      <CalendarWeekdays handle={handle as unknown as LooseHandle} />
      <Index each={weeks()}>
        {(week, index) => (
          <CalendarWeekRow
            handle={handle as unknown as LooseHandle}
            index={index}
            week={week}
            offset={() => offsets()[index] ?? 0}
          />
        )}
      </Index>
    </>
  );

  // Focus follows the day a gesture moved to. A host-driven month/selection
  // change does not set `focusDay`, so this never steals focus.
  const focusIso = createMemo(() => {
    const current = handle.state() as unknown as CalendarPartState;
    return current.focusIso;
  });
  createEffect(() => {
    const iso = focusIso();
    if (iso === undefined || grid === undefined) {
      return;
    }
    grid.querySelector<HTMLElement>('[data-date="' + iso + '"]')?.focus();
  });

  // The header parts are always read; each is `when`-gated in the primitive, so
  // they render nothing unless `header` is on.
  const headingText = (): string => {
    const part = handle.part("heading");
    return ((part?.state as { text?: string } | undefined)?.text) ?? "";
  };
  const headingContent = (): JSX.Element => reactiveText(headingText);
  const heading = usePart(handle, "heading", () => ({ children: headingContent }));

  const monthOptions = (): JSX.Element => {
    const shown = api.month();
    return (
      <>
        {api.months().map((choice) => (
          <option
            value={String(choice.value)}
            selected={choice.value === shown.month}
            disabled={choice.disabled === true}
          >
            {choice.label}
          </option>
        ))}
      </>
    );
  };
  const yearOptions = (): JSX.Element => {
    const shown = api.month();
    return (
      <>
        {api.years().map((year) => (
          <option value={String(year)} selected={year === shown.year}>
            {String(year)}
          </option>
        ))}
      </>
    );
  };
  const monthContent = (): JSX.Element => reactiveElement(monthOptions);
  const yearContent = (): JSX.Element => reactiveElement(yearOptions);
  let monthSelect: HTMLSelectElement | undefined;
  let yearSelect: HTMLSelectElement | undefined;
  const monthPart = usePart(handle, "month", () => ({
    ref: (node: HTMLSelectElement) => {
      monthSelect = node;
    },
    children: monthContent,
  }));
  const yearPart = usePart(handle, "year", () => ({
    ref: (node: HTMLSelectElement) => {
      yearSelect = node;
    },
    children: yearContent,
  }));

  createEffect(() => {
    handle.revision();
    const shown = api.month();
    if (monthSelect !== undefined && monthSelect.value !== String(shown.month)) {
      monthSelect.value = String(shown.month);
    }
    if (yearSelect !== undefined && yearSelect.value !== String(shown.year)) {
      yearSelect.value = String(shown.year);
    }
  });

  const headerContent = (): JSX.Element => (
    <>
      {heading}
      {monthPart}
      {yearPart}
    </>
  );
  const headerRow = usePart(handle, "header", () => ({ children: headerContent }));

  const gridPart = usePart<CalendarPartState>(
    handle,
    "root",
    () => ({ ...element, ref: setGrid, children: gridContent }),
    local.render,
  );

  if (local.header !== true) {
    return gridPart;
  }
  const frameContent = (): JSX.Element => (
    <>
      {headerRow}
      {gridPart}
    </>
  );
  return usePart(handle, "frame", () => ({ children: frameContent }));
}

/** A reactive element tree: Solid re-runs the read, unlike a static child. */
function reactiveElement(read: () => JSX.Element): JSX.Element {
  return <>{((): JSX.Element => read()) as unknown as JSX.Element}</>;
}
