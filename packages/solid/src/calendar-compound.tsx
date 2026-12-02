// The calendar's composition parts: previous/next, heading, the month and year
// selects, grids (one per shown month), weekday headers, week rows and days.
//
// `Calendar` and `DatePickerContent` both provide a `CalendarScope`, so the
// same parts compose a standalone calendar and the picker's panel. The grid at
// offset 0 is the primitive's own grid part (roving tab stop, keyboard
// grammar); grids at an offset are plain tables whose days select on click.
// Every day carries the selection's marks from `calendarDayMarks`.

import { createContext, For, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import {
  calendarDayMarks,
  calendarHeadingText,
  calendarMonthWeeks,
  calendarWeekdayLabels,
  toCivilDate,
} from "@bevelo/core";
import type { CalendarMode, CalendarSelection, CalendarWeekCell, CalendarWeekdayLabel } from "@bevelo/core";
import { usePart } from "./headless";
import type { HeadlessHandle } from "./headless";

interface CivilDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LooseHandle = HeadlessHandle<any, any, any>;

/** What the parts read; every member is an accessor so a render tracks it. */
export interface CalendarScope {
  readonly handle: LooseHandle;
  months(): readonly { value: number; label: string; disabled: boolean }[];
  years(): readonly number[];
  month(): CivilDate;
  locale(): string;
  weekStartsOn(): number;
  showOutsideDays(): boolean;
  fixedWeeks(): boolean;
  count(): number;
  pageBy(): "month" | "page";
  monthFormat(): "long" | "short" | "numeric";
  weekdayFormat(): "narrow" | "short" | "long";
  mode(): CalendarMode;
  allowUnavailable(): boolean;
  selection(): CalendarSelection;
  hovered(): string | undefined;
  today(): CivilDate | undefined;
  canStep(): { backward: boolean; forward: boolean };
  isUnavailable(date: CivilDate): boolean;
  isDisabled(date: CivilDate): boolean;
  stepMonth(delta: number): void;
  selectDay(date: CivilDate): void;
  hoverDay(iso: string | undefined): void;
  selectMonth(year: number, month: number): void;
}

export const CalendarScopeContext = createContext<CalendarScope>();
const GridOffsetContext = createContext(0);
const DayContext = createContext<{ cell: CalendarWeekCell; index: number; offset: number; disabled: boolean }>();

function addMonths(date: CivilDate, delta: number): CivilDate {
  const total = date.year * 12 + (date.month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1, day: 1 };
}

const isoOf = (date: CivilDate): string =>
  `${String(date.year).padStart(4, "0")}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;

/** A child Solid re-runs when what it reads changes; a part's children are read once. */
function reactive(read: () => JSX.Element): () => JSX.Element {
  return () => <>{read as unknown as JSX.Element}</>;
}

type ButtonProps = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  children?: JSX.Element | ((state: { month: string }) => JSX.Element);
};

function StepButton(props: ButtonProps & { direction: -1 | 1 }): JSX.Element {
  const scope = useContext(CalendarScopeContext);
  const [local, rest] = splitProps(props, ["direction", "children", "disabled"]);
  if (scope === undefined) return null;
  const step = (): number => (scope.pageBy() === "page" ? scope.count() : 1) * local.direction;
  const off = (): boolean => local.disabled === true || !(local.direction < 0 ? scope.canStep().backward : scope.canStep().forward);
  const content = (): JSX.Element => {
    const children = local.children;
    if (typeof children === "function") {
      return children({ month: calendarHeadingText(addMonths(scope.month(), step()), 1, scope.locale()) });
    }
    return children ?? <span aria-hidden="true">{local.direction < 0 ? "‹" : "›"}</span>;
  };
  return (
    <button
      type="button"
      aria-label={local.direction < 0 ? "Previous month" : "Next month"}
      data-part={local.direction < 0 ? "previous" : "next"}
      data-slot={local.direction < 0 ? "calendar-previous" : "calendar-next"}
      {...rest}
      disabled={off() || undefined}
      data-disabled={off() ? "" : undefined}
      onClick={(event) => {
        if (event.defaultPrevented || off()) return;
        event.preventDefault();
        scope.stepMonth(step());
      }}
    >
      {content()}
    </button>
  );
}

/** Steps back one month (or one page with `pageBy="page"`); disabled at `min`. */
export function CalendarPrevious(props: ButtonProps): JSX.Element {
  return <StepButton {...props} direction={-1} />;
}

/** Steps forward one month (or one page); disabled at `max`. */
export function CalendarNext(props: ButtonProps): JSX.Element {
  return <StepButton {...props} direction={1} />;
}

/** The shown months' heading; a function child receives `{ label, month, year }`. */
export function CalendarHeading(
  props: Omit<JSX.HTMLAttributes<HTMLHeadingElement>, "children"> & {
    children?: JSX.Element | ((heading: { label: string; month: number; year: number }) => JSX.Element);
  },
): JSX.Element {
  const scope = useContext(CalendarScopeContext);
  const [local, rest] = splitProps(props, ["children"]);
  if (scope === undefined) return null;
  const label = (): string => calendarHeadingText(scope.month(), scope.count(), scope.locale(), scope.monthFormat());
  const content = (): JSX.Element => {
    const children = local.children;
    if (typeof children === "function") {
      return children({ label: label(), month: scope.month().month, year: scope.month().year });
    }
    return children ?? label();
  };
  return usePart(scope.handle, "heading", () => ({ ...rest, children: reactive(content) }), undefined, { tag: "h2" });
}

type SelectProps = Omit<JSX.SelectHTMLAttributes<HTMLSelectElement>, "children"> & {
  children?: (state: { options: readonly { value: number; label: string; disabled: boolean }[]; value: number }) => JSX.Element;
};

function SelectPart(props: SelectProps & { kind: "month" | "year" }): JSX.Element {
  const scope = useContext(CalendarScopeContext);
  const [local, rest] = splitProps(props, ["kind", "children"]);
  if (scope === undefined) return null;
  const options = () =>
    local.kind === "month"
      ? scope.months()
      : scope.years().map((year) => ({ value: year, label: String(year), disabled: false }));
  const value = (): number => (local.kind === "month" ? scope.month().month : scope.month().year);
  return (
    <select
      data-part={local.kind}
      data-slot={local.kind === "month" ? "calendar-month-select" : "calendar-year-select"}
      aria-label={local.kind === "month" ? "Month" : "Year"}
      {...rest}
      value={String(value())}
      onChange={(event) => {
        const next = Number(event.currentTarget.value);
        if (!Number.isFinite(next)) return;
        if (local.kind === "month") scope.selectMonth(scope.month().year, next);
        else scope.selectMonth(next, scope.month().month);
      }}
    >
      {local.children !== undefined ? (
        local.children({ options: options(), value: value() })
      ) : (
        <For each={options()}>
          {(choice) => (
            <option value={String(choice.value)} disabled={choice.disabled || undefined} selected={choice.value === value()}>
              {choice.label}
            </option>
          )}
        </For>
      )}
    </select>
  );
}

/** A select over the twelve months; a function child receives `{ options, value }`. */
export function CalendarMonthSelect(props: SelectProps): JSX.Element {
  return <SelectPart {...props} kind="month" />;
}

/** A select over the bounded years; a function child receives `{ options, value }`. */
export function CalendarYearSelect(props: SelectProps): JSX.Element {
  return <SelectPart {...props} kind="year" />;
}

/** One month's table; `offset` shows a later month beside the first. */
export function CalendarGrid(
  props: JSX.HTMLAttributes<HTMLTableElement> & { offset?: number | undefined },
): JSX.Element {
  const scope = useContext(CalendarScopeContext);
  const [local, rest] = splitProps(props, ["offset", "children"]);
  if (scope === undefined) return null;
  const offset = local.offset ?? 0;
  const content = (): JSX.Element => (
    <GridOffsetContext.Provider value={offset}>{local.children}</GridOffsetContext.Provider>
  );
  if (offset === 0) return usePart(scope.handle, "root", () => ({ ...rest, children: content }), undefined, { tag: "table" });
  return (
    <table
      role="grid"
      aria-label={calendarHeadingText(addMonths(scope.month(), offset), 1, scope.locale())}
      data-part="grid"
      data-slot="calendar-grid"
      {...rest}
    >
      {content()}
    </table>
  );
}

/** The weekday header row; a function child renders the column at an index. */
export function CalendarWeekdays(
  props: Omit<JSX.HTMLAttributes<HTMLTableSectionElement>, "children"> & {
    children?: (index: number) => JSX.Element;
  },
): JSX.Element {
  const [local, rest] = splitProps(props, ["children"]);
  return (
    <thead {...rest}>
      <tr role="row" data-part="weekdays" data-slot="calendar-weekdays">
        <For each={[0, 1, 2, 3, 4, 5, 6]}>
          {(index) => (local.children !== undefined ? local.children(index) : <CalendarWeekday index={index} />)}
        </For>
      </tr>
    </thead>
  );
}

/** One weekday header; a function child receives `{ weekday, label, name, weekend }`. */
export function CalendarWeekday(
  props: Omit<JSX.ThHTMLAttributes<HTMLTableCellElement>, "children"> & {
    index?: number | undefined;
    children?: (state: CalendarWeekdayLabel) => JSX.Element;
  },
): JSX.Element {
  const scope = useContext(CalendarScopeContext);
  const [local, rest] = splitProps(props, ["index", "children"]);
  const day = (): CalendarWeekdayLabel =>
    calendarWeekdayLabels(scope?.locale() ?? "en-US", scope?.weekStartsOn() ?? 0, scope?.weekdayFormat())[(local.index ?? 0) % 7]!;
  return (
    <th scope="col" role="columnheader" data-part="weekday" data-slot="calendar-weekday" {...rest}>
      {local.children !== undefined ? (
        local.children(day())
      ) : (
        <abbr title={day().name} data-weekend={day().weekend ? "" : undefined}>
          {day().label}
        </abbr>
      )}
    </th>
  );
}

/** One cell's state as a `CalendarWeeks` function child receives it. */
export interface CalendarWeekCellState {
  readonly date: string;
  readonly civilDate: CivilDate;
  readonly label: string;
  readonly outside: boolean;
  readonly disabled: boolean;
}

/** The week rows of the grid's month; a function child renders one cell. */
export function CalendarWeeks(
  props: Omit<JSX.HTMLAttributes<HTMLTableSectionElement>, "children"> & {
    children?: (cell: CalendarWeekCellState) => JSX.Element;
  },
): JSX.Element {
  const scope = useContext(CalendarScopeContext);
  const offset = useContext(GridOffsetContext);
  const [local, rest] = splitProps(props, ["children"]);
  if (scope === undefined) return null;
  const rows = () => {
    const weeks = calendarMonthWeeks(addMonths(scope.month(), offset), scope.weekStartsOn(), scope.fixedWeeks());
    let index = 0;
    return weeks.map((week) =>
      week.map((cell) => {
        const hidden = !cell.inMonth && !scope.showOutsideDays();
        // The primitive indexes only the days it renders.
        return { cell, hidden, index: hidden ? -1 : index++ };
      }),
    );
  };
  return (
    <tbody {...rest}>
      <For each={rows()}>
        {(week) => (
          <tr role="row" data-part="week" data-slot="calendar-week">
            <For each={week}>
              {(entry) => {
                if (entry.hidden) return <td />;
                const disabled = scope.isDisabled(entry.cell.date);
                return (
                  <DayContext.Provider value={{ cell: entry.cell, index: entry.index, offset, disabled }}>
                    {local.children !== undefined
                      ? local.children({
                          date: entry.cell.iso,
                          civilDate: entry.cell.date,
                          label: String(entry.cell.date.day),
                          outside: !entry.cell.inMonth,
                          disabled,
                        })
                      : <CalendarDay />}
                  </DayContext.Provider>
                );
              }}
            </For>
          </tr>
        )}
      </For>
    </tbody>
  );
}

/** One day's state as a `CalendarDay` function child receives it. */
export interface CalendarDayState {
  readonly date: string;
  readonly label: string;
  readonly outside: boolean;
  readonly disabled: boolean;
  readonly selected: boolean;
  readonly unavailable: boolean;
  readonly today: boolean;
  readonly rangeStart: boolean;
  readonly rangeMiddle: boolean;
  readonly rangeEnd: boolean;
}

/** One day cell; a function child receives its state (selection, range marks, unavailable, today). */
export function CalendarDay(
  props: Omit<JSX.TdHTMLAttributes<HTMLTableCellElement>, "children"> & {
    value?: CivilDate | string | undefined;
    children?: JSX.Element | ((state: CalendarDayState) => JSX.Element);
  },
): JSX.Element {
  const scope = useContext(CalendarScopeContext);
  const day = useContext(DayContext);
  const [local, rest] = splitProps(props, ["value", "children"]);
  if (scope === undefined) return null;
  const date = (toCivilDate(local.value) ?? day?.cell.date) as CivilDate | undefined;
  if (date === undefined) return null;
  const iso = isoOf(date);
  const outside = day ? !day.cell.inMonth : false;
  const disabled = day?.disabled ?? scope.isDisabled(date);
  const unavailable = (): boolean => scope.isUnavailable(date);
  const today = (): boolean => {
    const current = scope.today();
    return current !== undefined && isoOf(current) === iso;
  };
  const marks = () => calendarDayMarks(iso, scope.selection(), scope.mode(), scope.hovered());
  const hover = (): void => {
    if (scope.mode() !== "range") return;
    scope.hoverDay(disabled || (!scope.allowUnavailable() && unavailable()) ? undefined : iso);
  };
  const content = (): JSX.Element => {
    const children = local.children;
    if (typeof children === "function") {
      const m = marks();
      return children({
        date: iso,
        label: String(date.day),
        outside,
        disabled,
        selected: m.selected,
        unavailable: unavailable(),
        today: today(),
        rangeStart: m.rangeStart,
        rangeMiddle: m.rangeMiddle,
        rangeEnd: m.rangeEnd,
      });
    }
    return children ?? String(date.day);
  };
  const markAttrs = () => {
    const m = marks();
    return {
      ...rest,
      "data-selected": m.selected ? "" : undefined,
      "aria-selected": m.selected ? ("true" as const) : undefined,
      "data-range-start": m.rangeStart ? "" : undefined,
      "data-range-end": m.rangeEnd ? "" : undefined,
      "data-in-range": m.rangeMiddle ? "" : undefined,
      "data-range-middle": m.rangeMiddle ? "" : undefined,
      "data-unavailable": unavailable() ? "" : undefined,
      "data-today": today() ? "" : undefined,
      "aria-current": today() ? ("date" as const) : undefined,
      onMouseEnter: hover,
      onFocus: hover,
    };
  };
  if ((day?.offset ?? 0) === 0 && day !== undefined) {
    return usePart(scope.handle, "day", () => ({ ...markAttrs(), children: reactive(content) }), undefined, {
      index: day.index,
      tag: "td",
    });
  }
  return (
    <td
      role="gridcell"
      data-part="day"
      data-slot="calendar-day"
      data-date={iso}
      data-outside={outside ? "" : undefined}
      data-disabled={disabled ? "" : undefined}
      aria-disabled={disabled ? "true" : undefined}
      tabIndex={-1}
      {...markAttrs()}
      onClick={(event) => {
        if (!event.defaultPrevented) scope.selectDay(date);
      }}
    >
      {content()}
    </td>
  );
}

/** The default composition: previous, heading, next, then one grid per shown month. */
export function DefaultCalendarParts(props: { count: number }): JSX.Element {
  return (
    <>
      <div data-slot="row">
        <CalendarPrevious />
        <CalendarHeading />
        <CalendarNext />
      </div>
      <div data-slot="row">
        <For each={Array.from({ length: props.count }, (_, offset) => offset)}>
          {(offset) => (
            <CalendarGrid offset={offset}>
              <CalendarWeekdays />
              <CalendarWeeks />
            </CalendarGrid>
          )}
        </For>
      </div>
    </>
  );
}

