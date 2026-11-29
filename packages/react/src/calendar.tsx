/**
 * @stable
 *
 * The calendar on the headless path: the primitive owns the month, the roving
 * tab stop, the keyboard grammar, the day/ARIA attributes and the heading's
 * month names; React owns every element and the one thing the kernel cannot do —
 * move DOM focus to the cell the tab stop moved to.
 *
 * The markup is the view-based component's: the grid is
 * `div[role="grid"][data-slot="calendar-grid"]` with a weekday row and one row per
 * week, each cell a `div[role="gridcell"][data-part="day"]`; with `header` the
 * grid sits inside `div[data-slot="calendar"]` under the heading and the two
 * selects. The selects are controlled from the shown month, and the options come
 * from the primitive (`api.months()` / `api.years()`), so the locale's month names
 * are formatted once in core rather than twice here.
 *
 * Focus follows `focusDay`: only a gesture (a key, a click) sets it, so a host
 * changing `month` or `selected` re-renders the grid without stealing the user's
 * focus, while an arrow key lands on the cell the tab stop moved to.
 */
import { createElement, Fragment, useCallback, useMemo, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import {
  calendarPrimitive,
  type CalendarPartState,
  type PrimitiveCalendarApi,
} from "@ui-kit/core";
import { formatISODate } from "@ui-kit/date";
import type { CivilDate } from "@ui-kit/date";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

/** The props `Calendar` takes. */
export type CalendarProps = {
  /** The month to show. Controlled: the host's value wins while supplied. */
  month?: CivilDate;
  /** The month an uncontrolled calendar opens on; read once. */
  defaultMonth?: CivilDate;
  /** What the calendar marks as today; never read from the clock. */
  today?: CivilDate;
  /** First column of the grid, 0 (Sunday) through 6 (Saturday). */
  weekStartsOn?: number;
  /** Whether the first and last rows include days of adjacent months. */
  showOutsideDays?: boolean;
  /** Whether every month occupies exactly six rows. */
  fixedWeeks?: boolean;
  /** The host's choice; reported on, never changed here. */
  selected?: CivilDate;
  /** Called for every day so a host can block dates. */
  isDateDisabled?: (date: CivilDate) => boolean;
  /** Disables the whole calendar: no tab stop, no selection. */
  disabled?: boolean;
  /** Keeps the grid reachable but refuses a selection. */
  readOnly?: boolean;
  /** BCP 47 tag for the weekday names, the heading and the month names. */
  locale?: string;
  /** Renders the frame with the heading and the month/year selects. */
  header?: boolean;
  /** Earliest day people may pick; also bounds the month/year selects. */
  min?: CivilDate;
  /** Latest day people may pick; also bounds the month/year selects. */
  max?: CivilDate;
  /** Reports a month the heading's selects ask for. */
  onMonthChange?: (month: CivilDate) => void;
  /** Accessible name of the grid. */
  label?: string;
  /** Reports a chosen day. The host owns the state that follows. */
  onSelect?: (date: CivilDate) => void;
  id?: string;
  className?: string;
  style?: CSSProperties;
  /** Replace the grid's element. The frame, when `header` is on, is this
   * wrapper's composition; the grid is the part the primitive owns. */
  render?: RenderProp<PartElementProps<CalendarPartState>, CalendarPartState>;
  /** The grid element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`focusedDate`, `moveTo`, `select`, ...) while mounted. */
  controller?: Controller<PrimitiveCalendarApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type LooseHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

interface WeekProps {
  readonly handle: LooseHandle;
  /** Week position in the grid, for the `week` part's address. */
  readonly index: number;
  /** Flat index of the week's first day, for the day addresses. */
  readonly offset: number;
  readonly days: readonly CivilDate[];
}

/**
 * One week row. Its own component so a month with five or six rows keeps the
 * parent's hook count still.
 */
function CalendarWeekRow(props: WeekProps): ReactNode {
  const { handle, index, offset, days } = props;
  const cells = days.map((date, position) =>
    createElement(CalendarDayCell, {
      key: formatISODate(date),
      handle,
      index: offset + position,
      date,
    }),
  );
  return usePart(
    handle,
    "week",
    { children: createElement(Fragment, null, ...cells) },
    undefined,
    { index },
  );
}

interface DayProps {
  readonly handle: LooseHandle;
  readonly index: number;
  readonly date: CivilDate;
}

/** One day cell; its text is the day number, as the view-based cell rendered it. */
function CalendarDayCell(props: DayProps): ReactNode {
  const { handle, index, date } = props;
  return usePart(handle, "day", { children: String(date.day) }, undefined, { index });
}

interface WeekdayProps {
  readonly handle: LooseHandle;
  readonly index: number;
}

/**
 * One weekday header cell; the name comes from the part's state, so the locale
 * and the first column stay core's decision.
 */
function CalendarWeekday(props: WeekdayProps): ReactNode {
  const { handle, index } = props;
  return usePart(
    handle,
    "weekday",
    { children: (partState: { name?: string }) => partState.name ?? "" },
    undefined,
    { index },
  );
}

interface WeekdaysProps {
  readonly handle: LooseHandle;
}

/** The weekday header row: always seven columns. */
function CalendarWeekdays(props: WeekdaysProps): ReactNode {
  const { handle } = props;
  const cells = Array.from({ length: 7 }, (_, index) =>
    createElement(CalendarWeekday, { key: index, handle, index }),
  );
  return usePart(handle, "weekdays", { children: createElement(Fragment, null, ...cells) });
}

export function Calendar(props: CalendarProps): ReactElement {
  const {
    month,
    defaultMonth,
    today,
    weekStartsOn,
    showOutsideDays,
    fixedWeeks,
    selected,
    isDateDisabled,
    disabled = false,
    readOnly = false,
    locale = "en-US",
    header = false,
    min,
    max,
    onMonthChange,
    label = "Calendar",
    onSelect,
    id,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(calendarPrimitive, {
    ...(month === undefined ? {} : { month }),
    ...(defaultMonth === undefined ? {} : { defaultMonth }),
    ...(today === undefined ? {} : { today }),
    ...(weekStartsOn === undefined ? {} : { weekStartsOn }),
    ...(showOutsideDays === undefined ? {} : { showOutsideDays }),
    ...(fixedWeeks === undefined ? {} : { fixedWeeks }),
    ...(selected === undefined ? {} : { selected }),
    ...(isDateDisabled === undefined ? {} : { isDateDisabled }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(onMonthChange === undefined ? {} : { onMonthChange }),
    ...(onSelect === undefined ? {} : { onSelect }),
    disabled,
    readOnly,
    header,
    label,
    locale,
  });

  const api = handle.api;
  useControllerAttach(controller, api);
  const state = handle.state as unknown as CalendarPartState;
  const gridRef = useRef<HTMLElement | null>(null);

  // The grid node is kept so a move can focus the cell the primitive chose; the
  // host's ref receives the same node.
  const setNode = useCallback(
    (node: Element | null) => {
      gridRef.current = node instanceof HTMLElement ? node : null;
    },
    [],
  );
  const capture = useMemo(
    () => mergeRefs<HTMLElement>(setNode, ref as Ref<HTMLElement> | undefined),
    [setNode, ref],
  );

  // A move reports the day it landed on; a host-driven month/selection change
  // does not, so this never steals focus from someone reading the page.
  const focusIso = state.focusIso;
  useIsomorphicLayoutEffect(() => {
    if (focusIso === undefined) {
      return;
    }
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${focusIso}"]`)?.focus();
  }, [focusIso]);

  // Every part is read unconditionally: a header part is absent (null) unless
  // `header` is on, and the hooks cannot be conditional.
  const heading = usePart(
    handle as never,
    "heading",
    { children: (partState: { text?: string }) => partState.text ?? "" },
  );
  const monthSelect = usePart(handle as never, "month", {
    children: api.months().map((choice) =>
      createElement(
        "option",
        {
          key: choice.value,
          value: String(choice.value),
          disabled: choice.disabled === true ? true : undefined,
        },
        choice.label,
      ),
    ),
  });
  const yearSelect = usePart(handle as never, "year", {
    children: api.years().map((year) =>
      createElement("option", { key: year, value: String(year) }, String(year)),
    ),
  });
  const headerRow = usePart(handle as never, "header", {
    children: createElement(Fragment, null, heading, monthSelect, yearSelect),
  });

  const weeks = api.grid().weeks;
  let offset = 0;
  const weekRows = weeks.map((week, index) => {
    const row = createElement(CalendarWeekRow, {
      key: `week:${formatISODate(week[0]?.date ?? state.month)}`,
      handle: handle as unknown as LooseHandle,
      index,
      offset,
      days: week.map((cell) => cell.date),
    });
    offset += week.length;
    return row;
  });

  const grid = usePart(
    handle as never,
    "root",
    {
      ...element,
      id,
      className,
      style,
      ref: capture,
      children: createElement(
        Fragment,
        null,
        createElement(CalendarWeekdays, {
          handle: handle as unknown as LooseHandle,
        }),
        ...weekRows,
      ),
    },
    render as never,
  );

  // The frame is read unconditionally (its `when` hides it without a header), so
  // the hook order never depends on the `header` prop.
  const frame = usePart(handle as never, "frame", {
    children: createElement(Fragment, null, headerRow, grid),
  });
  if (!header) {
    return grid as ReactElement;
  }
  return frame as ReactElement;
}

// `toChildren` names this component in its refusal message, and the name it has
// always used is the definition's, not the React export's.
Calendar.displayName = "calendar";

/** A controller for a `Calendar`: its api, once the grid is mounted. */
export function createCalendarController(): Controller<PrimitiveCalendarApi> {
  return createController<PrimitiveCalendarApi>();
}

export {
  CalendarHeading,
  CalendarMonth,
  CalendarYear,
} from "./calendar-parts";
export type { CalendarRootProps } from "./calendar-parts";
