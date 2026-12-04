/**
 * @stable
 *
 * The calendar on the headless path: the primitive owns the month, the roving
 * tab stop, the keyboard grammar, the day/ARIA attributes and the heading's
 * month names; React owns every element and the one thing the kernel cannot do,
 * moving DOM focus to the cell the tab stop moved to.
 */
import { createElement, Fragment, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import {
  calendarPrimitive,
  weekPolicyFor,
  type CalendarPartState,
  type PrimitiveCalendarApi,
} from "@bevelo/core";
import {
  addDays,
  addMonths,
  compare,
  formatISODate,
  generateMonthGrid,
  startOfMonth,
} from "@bevelo/date";
import type { CivilDate, Weekday } from "@bevelo/date";
import {
  CalendarCompoundContext,
  CalendarDayIndexContext,
  CalendarGridContext,
  matchesDate,
  rangeHasUnavailable,
  toCivilDate,
  type CalendarCompoundScope,
  type CalendarMode,
  type DateMatcher,
  type LooseCalendarHandle,
} from "./calendar-context";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import { renderElement } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";
import * as CalendarParts from "./calendar-parts";

export { toCivilDate };
export type { CalendarMode, DateMatcher };
export type CalendarValueInput =
  | CivilDate
  | string
  | readonly string[]
  | { readonly start?: CivilDate | string | undefined; readonly end?: CivilDate | string | undefined }
  | undefined;
export type CalendarValue = CalendarValueInput;

export interface CalendarChangeDetails {
  readonly reason: string;
}

export interface CalendarControllerApi extends PrimitiveCalendarApi {
  setValue(next: CalendarValueInput): void;
  focus(target: CivilDate | string): void;
  setMonth(target: CivilDate | string): void;
}

function civilDateKey(input: CivilDate | string | undefined): string {
  if (input === undefined) return "";
  return typeof input === "string" ? input : `${input.year}-${input.month}-${input.day}`;
}

/** Builds week rows for any month using @bevelo/date. */
function weeksForMonth(
  month: CivilDate,
  weekStartsOn: number,
  fixedWeeks: boolean,
): readonly (readonly { readonly date: CivilDate; readonly inMonth: boolean }[])[] {
  const safeStart = ((((Math.trunc(weekStartsOn) || 0) % 7) + 7) % 7) as Weekday;
  const grid = generateMonthGrid({
    month: { year: month.year, month: month.month, day: 1 },
    weekStartsOn: safeStart,
    showOutsideDays: true,
  });
  const rows = grid.map((week) =>
    week.map((cell) => ({ date: cell.date, inMonth: cell.inMonth })),
  );
  if (fixedWeeks && rows.length > 0 && rows.length < 6) {
    while (rows.length < 6) {
      const previous = rows[rows.length - 1];
      if (!previous) break;
      rows.push(previous.map((cell) => ({ date: addDays(cell.date, 7), inMonth: false })));
    }
  }
  return rows;
}

/** The props `Calendar` takes. */
export type CalendarProps = {
  mode?: CalendarMode;
  value?: CalendarValueInput;
  defaultValue?: CalendarValueInput;
  onChange?: (value: any, details?: any) => void;
  month?: CivilDate | string;
  defaultMonth?: CivilDate | string;
  today?: CivilDate | string;
  weekStartsOn?: number;
  showOutsideDays?: boolean;
  fixedWeeks?: boolean;
  selected?: CivilDate | string;
  isDateDisabled?: (date: CivilDate) => boolean;
  unavailable?: DateMatcher | readonly DateMatcher[];
  allowUnavailable?: boolean;
  deselectable?: boolean;
  minDays?: number;
  maxDays?: number;
  disabled?: boolean;
  readOnly?: boolean;
  locale?: string;
  months?: number;
  pageBy?: "month" | "page";
  monthFormat?: "long" | "short" | "numeric";
  weekdayFormat?: "narrow" | "short" | "long";
  header?: boolean;
  min?: CivilDate | string;
  max?: CivilDate | string;
  onMonthChange?: (month: any, details?: any) => void;
  label?: string;
  onSelect?: (date: CivilDate) => void;
  id?: string;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  render?: RenderProp<PartElementProps<CalendarPartState>, CalendarPartState>;
  ref?: Ref<HTMLElement>;
  controller?: Controller<CalendarControllerApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

function CalendarWeekRow(props: {
  readonly handle: LooseCalendarHandle;
  readonly index: number;
  readonly offset: number;
  readonly days: readonly CivilDate[];
}): ReactNode {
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

function CalendarDayCell(props: {
  readonly handle: LooseCalendarHandle;
  readonly index: number;
  readonly date: CivilDate;
}): ReactNode {
  const { handle, index, date } = props;
  return usePart(handle, "day", { children: String(date.day) }, undefined, { index });
}

function CalendarWeekdaySlot(props: {
  readonly handle: LooseCalendarHandle;
  readonly index: number;
}): ReactNode {
  const { handle, index } = props;
  return usePart(
    handle,
    "weekday",
    { children: (partState: { name?: string }) => partState.name ?? "" },
    undefined,
    { index },
  );
}

function CalendarWeekdaysRow(props: { readonly handle: LooseCalendarHandle }): ReactNode {
  const { handle } = props;
  const cells = Array.from({ length: 7 }, (_, index) =>
    createElement(CalendarWeekdaySlot, { key: index, handle, index }),
  );
  return usePart(handle, "weekdays", { children: createElement(Fragment, null, ...cells) });
}

function normalizeValueToSet(
  val: CalendarValueInput,
  selected: CivilDate | string | undefined,
  mode: CalendarMode = "single",
): { set: Set<string>; start?: string; end?: string; primary?: CivilDate } {
  const set = new Set<string>();
  const singleSelected = toCivilDate(selected);
  if (singleSelected) {
    set.add(formatISODate(singleSelected));
    return { set, primary: singleSelected };
  }
  if (typeof val === "string") {
    const c = toCivilDate(val);
    if (c) {
      const iso = formatISODate(c);
      set.add(iso);
      return { set, ...(mode === "range" ? { start: iso } : {}), primary: c };
    }
    return { set };
  }
  if (Array.isArray(val)) {
    if (mode === "range") {
      const s = toCivilDate(val[0]);
      const e = toCivilDate(val[1]);
      let startIso = s ? formatISODate(s) : undefined;
      let endIso = e ? formatISODate(e) : undefined;
      if (startIso && endIso && startIso > endIso) {
        [startIso, endIso] = [endIso, startIso];
      }
      if (startIso) set.add(startIso);
      if (endIso) set.add(endIso);
      const primary = s ?? e;
      return {
        set,
        ...(startIso ? { start: startIso } : {}),
        ...(endIso ? { end: endIso } : {}),
        ...(primary ? { primary } : {}),
      };
    }
    let primary: CivilDate | undefined;
    for (const item of val) {
      const c = toCivilDate(item);
      if (c) {
        set.add(formatISODate(c));
        if (!primary) primary = c;
      }
    }
    return { set, ...(primary ? { primary } : {}) };
  }
  if (val && typeof val === "object" && "year" in val) {
    const c = val as CivilDate;
    const iso = formatISODate(c);
    set.add(iso);
    return { set, ...(mode === "range" ? { start: iso } : {}), primary: c };
  }
  if (val && typeof val === "object") {
    const r = val as { start?: CivilDate | string; end?: CivilDate | string };
    const s = toCivilDate(r.start);
    const e = toCivilDate(r.end);
    let startIso = s ? formatISODate(s) : undefined;
    let endIso = e ? formatISODate(e) : undefined;
    if (startIso && endIso && startIso > endIso) {
      [startIso, endIso] = [endIso, startIso];
    }
    if (startIso) set.add(startIso);
    if (endIso) set.add(endIso);
    const primary = s ?? e;
    return {
      set,
      ...(startIso ? { start: startIso } : {}),
      ...(endIso ? { end: endIso } : {}),
      ...(primary ? { primary } : {}),
    };
  }
  return { set };
}

function formatMonthHeadingText(
  month: CivilDate,
  months: number,
  locale: string,
  monthFormat: "long" | "short" | "numeric",
): string {
  const fmt = new Intl.DateTimeFormat(locale, {
    month: monthFormat,
    year: "numeric",
    timeZone: "UTC",
  });
  const first = new Date(Date.UTC(month.year, month.month - 1, 1));
  if (months <= 1) {
    return fmt.format(first);
  }
  const lastMonth = addMonths(month, months - 1);
  const last = new Date(Date.UTC(lastMonth.year, lastMonth.month - 1, 1));
  return fmt.formatRange(first, last);
}

export function Calendar(props: CalendarProps): ReactElement {
  const {
    mode = "single",
    value: controlledValue,
    defaultValue,
    onChange,
    month: monthInput,
    defaultMonth: defaultMonthInput,
    today: todayInput,
    weekStartsOn,
    showOutsideDays,
    fixedWeeks,
    selected: selectedInput,
    isDateDisabled,
    unavailable,
    allowUnavailable = false,
    deselectable = false,
    minDays,
    maxDays,
    disabled = false,
    readOnly = false,
    locale = "en-US",
    months: monthsProp = 1,
    pageBy = "month",
    monthFormat = "long",
    weekdayFormat = "short",
    header: headerProp,
    min: minInput,
    max: maxInput,
    onMonthChange,
    label = "Calendar",
    onSelect,
    id,
    children,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const isCompound = children !== undefined;
  const header = headerProp ?? isCompound;
  const weekStart = weekStartsOn ?? weekPolicyFor(locale).firstDay;
  const monthsCount = Math.max(1, Math.floor(monthsProp) || 1);
  const [uncontrolledValue, setUncontrolledValue] = useState<CalendarValueInput>(defaultValue);
  const [hoveredIso, setHoveredIso] = useState<string | undefined>(undefined);
  // The first press of a range: shown as the range's start, but not a value
  // until the second press completes the range.
  const [anchorIso, setAnchorIso] = useState<string | undefined>(undefined);
  const currentVal = controlledValue !== undefined ? controlledValue : uncontrolledValue;
  const normalized = useMemo(
    () => normalizeValueToSet(currentVal, selectedInput, mode),
    [currentVal, selectedInput, mode],
  );
  const picking = mode === "range" && anchorIso !== undefined;
  const selectedSet = picking ? new Set([anchorIso]) : normalized.set;
  const rangeStart = picking ? anchorIso : normalized.start;
  const rangeEnd = picking ? undefined : normalized.end;
  const primary = normalized.primary;

  const monthKey = civilDateKey(monthInput);
  const month = useMemo(() => toCivilDate(monthInput), [monthKey]);
  const primaryKey = primary ? `${primary.year}-${primary.month}-${primary.day}` : "";
  const stablePrimary = useMemo(() => primary, [primaryKey]);
  const defaultMonthInputKey = civilDateKey(defaultMonthInput);
  const defaultMonth = useMemo(
    () => toCivilDate(defaultMonthInput) ?? (!month ? stablePrimary : undefined),
    [defaultMonthInputKey, month, stablePrimary],
  );
  const todayKey = civilDateKey(todayInput);
  const today = useMemo(() => toCivilDate(todayInput), [todayKey]);
  const minKey = civilDateKey(minInput);
  const min = useMemo(() => toCivilDate(minInput), [minKey]);
  const maxKey = civilDateKey(maxInput);
  const max = useMemo(() => toCivilDate(maxInput), [maxKey]);

  const unavailableRef = useRef(unavailable);
  unavailableRef.current = unavailable;
  const isDayUnavailable = useCallback(
    (date: CivilDate) => matchesDate(date, unavailableRef.current),
    [],
  );

  const emitChange = useCallback(
    (next: unknown, reason: string) => {
      onChange?.(next, { reason });
    },
    [onChange],
  );

  const apiRef = useRef<PrimitiveCalendarApi | null>(null);
  const monthReasonRef = useRef<string>("list-navigation");
  const isStringMonth =
    isCompound || typeof monthInput === "string" || typeof defaultMonthInput === "string";

  const selectDayImpl = (date: CivilDate): void => {
    if (disabled || readOnly) return;
    if (!allowUnavailable && matchesDate(date, unavailableRef.current)) return;
    // The month a press on another month's day turns to reports this press.
    monthReasonRef.current = "item-press";
    queueMicrotask(() => {
      monthReasonRef.current = "list-navigation";
    });
    onSelect?.(date);
    if (onChange || controlledValue === undefined) {
      const iso = formatISODate(date);
      let next: unknown = iso;
      if (mode === "single") {
        next = deselectable && selectedSet.has(iso) ? undefined : iso;
      } else if (mode === "multiple") {
        const nextArr = selectedSet.has(iso)
          ? [...selectedSet].filter((x) => x !== iso)
          : [...selectedSet, iso];
        next = nextArr.sort();
      } else if (mode === "range") {
        if (!picking || !rangeStart) {
          setAnchorIso(iso);
          setHoveredIso(undefined);
          return;
        } else {
          const [start, end] = iso < rangeStart ? [iso, rangeStart] : [rangeStart, iso];
          const sDate = toCivilDate(start);
          const eDate = toCivilDate(end);
          if (
            sDate &&
            eDate &&
            !allowUnavailable &&
            rangeHasUnavailable(
              sDate,
              eDate,
              isDayUnavailable,
              (d) => apiRef.current?.isDisabled(d) ?? false,
              false,
            )
          ) {
            // Restart from the pressed date instead of making a range over blocked dates.
            setAnchorIso(iso);
            setHoveredIso(undefined);
            return;
          } else {
            const daysCount =
              Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
            if (minDays !== undefined && daysCount < minDays) return;
            if (maxDays !== undefined && daysCount > maxDays) return;
            next = [start, end];
            setAnchorIso(undefined);
            setHoveredIso(undefined);
          }
        }
      }
      if (controlledValue === undefined) {
        setUncontrolledValue(next as CalendarValueInput);
      }
      emitChange(next, "item-press");
    }
  };
  const selectDayRef = useRef(selectDayImpl);
  selectDayRef.current = selectDayImpl;
  const stableOnSelect = useCallback((date: CivilDate) => selectDayRef.current(date), []);

  const isDateDisabledRef = useRef(isDateDisabled);
  isDateDisabledRef.current = isDateDisabled;
  const stableIsDateDisabled = useCallback(
    (date: CivilDate) => isDateDisabledRef.current?.(date) ?? false,
    [],
  );
  const hasIsDateDisabled = isDateDisabled !== undefined;

  const onMonthChangeRef = useRef({ onMonthChange, isStringMonth });
  onMonthChangeRef.current = { onMonthChange, isStringMonth };
  const stableOnMonthChange = useCallback((m: CivilDate) => {
    const fn = onMonthChangeRef.current.onMonthChange;
    if (!fn) return;
    const reason = monthReasonRef.current;
    monthReasonRef.current = "list-navigation";
    if (onMonthChangeRef.current.isStringMonth) {
      const ym = `${String(m.year).padStart(4, "0")}-${String(m.month).padStart(2, "0")}`;
      if (fn.length >= 2) {
        fn(ym, { reason });
      } else {
        fn(ym);
      }
      return;
    }
    if (fn.length >= 2) {
      fn(m, { reason });
    } else {
      fn(m);
    }
  }, []);
  const hasOnMonthChange = onMonthChange !== undefined;

  const primitiveSelected = !isCompound || mode === "single" ? stablePrimary : undefined;

  const handle = usePrimitive(calendarPrimitive, {
    ...(month === undefined ? {} : { month }),
    ...(defaultMonth === undefined ? {} : { defaultMonth }),
    ...(today === undefined ? {} : { today }),
    weekStartsOn: weekStart,
    ...(showOutsideDays === undefined ? {} : { showOutsideDays }),
    ...(fixedWeeks === undefined ? {} : { fixedWeeks }),
    ...(primitiveSelected === undefined ? {} : { selected: primitiveSelected }),
    ...(hasIsDateDisabled ? { isDateDisabled: stableIsDateDisabled } : {}),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(hasOnMonthChange ? { onMonthChange: stableOnMonthChange } : {}),
    months: monthsCount,
    onSelect: stableOnSelect,
    disabled,
    readOnly,
    header,
    label,
    locale,
  });

  const api = handle.api;
  apiRef.current = api;
  const controlledRef = useRef(controlledValue !== undefined);
  controlledRef.current = controlledValue !== undefined;
  const emitValueRef = useRef(emitChange);
  emitValueRef.current = emitChange;

  const controllerApi = useMemo<CalendarControllerApi>(
    () => ({
      grid: () => api.grid(),
      days: () => api.days(),
      focusedDate: () => api.focusedDate(),
      tabStop: () => api.tabStop(),
      month: () => api.month(),
      months: () => api.months(),
      years: () => api.years(),
      weekdayNames: () => api.weekdayNames(),
      heading: () => api.heading(),
      isDisabled: (d) => api.isDisabled(d),
      moveTo: (d) => api.moveTo(d),
      select: (d) => api.select(d),
      pickMonth: (target) => api.pickMonth(target),
      handleKey: (k) => api.handleKey(k),
      setValue(next) {
        if (!controlledRef.current) {
          setUncontrolledValue(next);
        }
        emitValueRef.current(next, "imperative");
      },
      focus(target) {
        const d = toCivilDate(target);
        if (!d) return;
        monthReasonRef.current = "imperative";
        api.pickMonth(startOfMonth(d));
        api.moveTo(d);
      },
      setMonth(target) {
        const d = toCivilDate(target);
        if (!d) return;
        monthReasonRef.current = "imperative";
        api.pickMonth(startOfMonth(d));
      },
    }),
    [api],
  );
  useControllerAttach(controller, controllerApi);
  const state = handle.state as unknown as CalendarPartState;

  if (isCompound) {
    const shown = startOfMonth(state.month);
    const canStepBackward =
      !disabled &&
      (min === undefined || compare(addMonths(shown, -1), startOfMonth(min)) >= 0);
    const forwardStepCheck = monthsCount > 1 ? monthsCount : 1;
    const canStepForward =
      !disabled &&
      (max === undefined || compare(addMonths(shown, forwardStepCheck), startOfMonth(max)) <= 0);
    const scope: CalendarCompoundScope = {
      handle: handle as unknown as LooseCalendarHandle,
      api,
      month: shown,
      locale,
      weekStartsOn: weekStart,
      showOutsideDays: showOutsideDays !== false,
      fixedWeeks: fixedWeeks === true,
      months: monthsCount,
      pageBy,
      monthFormat,
      weekdayFormat,
      mode,
      allowUnavailable,
      minDays,
      maxDays,
      selectedSet,
      rangeStart,
      rangeEnd,
      hoveredIso,
      today,
      canStepBackward,
      canStepForward,
      isUnavailable: isDayUnavailable,
      isDisabled: (date) => api.isDisabled(date),
      onStepMonth: (delta) => {
        monthReasonRef.current = delta < 0 ? "previous-press" : "next-press";
        api.pickMonth(addMonths(shown, delta));
      },
      onSelectDay: (date) => api.select(date),
      onHoverDay: (iso) => {
        if (mode === "range") {
          setHoveredIso((cur) => (cur === iso ? cur : iso));
        }
      },
      onSelectMonth: (year, nextMonth) => {
        monthReasonRef.current = "select-change";
        api.pickMonth({ year, month: nextMonth, day: 1 });
      },
    };
    const elementRecord = element as Record<string, unknown>;
    const hostOnKeyDown = elementRecord["onKeyDown"] as ((e: React.KeyboardEvent) => void) | undefined;
    const hostOnMouseLeave = elementRecord["onMouseLeave"] as ((e: React.MouseEvent) => void) | undefined;
    return createElement(
      CalendarCompoundContext.Provider,
      { value: scope },
      createElement(
        "div",
        {
          "data-slot": "calendar",
          ...(disabled ? { "data-disabled": "" } : {}),
          id,
          className,
          style,
          ref,
          ...element,
          onMouseLeave: (event: React.MouseEvent) => {
            hostOnMouseLeave?.(event);
            if (mode === "range") {
              setHoveredIso(undefined);
            }
          },
          onKeyDown: (event: React.KeyboardEvent) => {
            hostOnKeyDown?.(event);
            if (event.defaultPrevented) return;
            if (event.key === "Escape" && picking) {
              event.preventDefault();
              setHoveredIso(undefined);
              setAnchorIso(undefined);
            }
          },
        },
        children,
      ),
    );
  }

  const previousButton = usePart(handle as never, "previous", {
    children: createElement("span", { "aria-hidden": "true" }, "\u2039"),
  });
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
  const nextButton = usePart(handle as never, "next", {
    children: createElement("span", { "aria-hidden": "true" }, "\u203a"),
  });
  const headerRow = usePart(handle as never, "header", {
    children: createElement(
      Fragment,
      null,
      previousButton,
      heading,
      monthSelect,
      yearSelect,
      nextButton,
    ),
  });

  const weeks = api.grid().weeks;
  let offset = 0;
  const weekRows = weeks.map((week, index) => {
    const row = createElement(CalendarWeekRow, {
      key: `week:${formatISODate(week[0]?.date ?? state.month)}`,
      handle: handle as unknown as LooseCalendarHandle,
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
      ref,
      children: createElement(
        Fragment,
        null,
        createElement(CalendarWeekdaysRow, {
          handle: handle as unknown as LooseCalendarHandle,
        }),
        ...weekRows,
      ),
    },
    render as never,
  );

  const frame = usePart(handle as never, "frame", {
    children: createElement(Fragment, null, headerRow, grid),
  });
  if (!header) {
    return grid as ReactElement;
  }
  return frame as ReactElement;
}

Calendar.displayName = "calendar";

/** A controller for a `Calendar`: its api, once the grid is mounted. */
export function createCalendarController(): Controller<CalendarControllerApi> {
  return createController<CalendarControllerApi>();
}

/**
 * Whether a cell shows nothing: another month's day while outside days are
 * hidden, or one a neighbouring grid of the same calendar already shows, so a
 * date appears once on screen.
 */
function isHiddenCell(
  cell: { readonly date: CivilDate; readonly inMonth: boolean },
  month: CivilDate,
  offset: number,
  scope: CalendarCompoundScope,
): boolean {
  if (cell.inMonth) return false;
  if (!scope.showOutsideDays) return true;
  return compare(cell.date, month) < 0 ? offset !== 0 : offset !== scope.months - 1;
}

/** Whether a range from `start` to `end` would have fewer than `minDays` or more than `maxDays` days. */
function rangeLengthBlocked(
  start: string,
  end: string,
  minDays: number | undefined,
  maxDays: number | undefined,
): boolean {
  const days = Math.abs(Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000)) + 1;
  return (minDays !== undefined && days < minDays) || (maxDays !== undefined && days > maxDays);
}

/** A day's accessible name, its full date: "Friday, October 16, 2026". */
function dayName(date: CivilDate, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(date.year, date.month - 1, date.day)));
}

function stepLabel(scope: CalendarCompoundScope, delta: number): string {
  const target = addMonths(scope.month, delta);
  return new Date(Date.UTC(target.year, target.month - 1, 1)).toLocaleString(scope.locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function CalendarPrevious({
  children,
  render,
  onClick,
  disabled: disabledProp,
  ...rest
}: ComponentPropsWithoutRef<"button"> & {
  readonly render?: RenderProp<Record<string, unknown>, { readonly month: string }> | undefined;
}): ReactNode {
  const scope = useContext(CalendarCompoundContext);
  if (scope === null) return null;
  const step = scope.pageBy === "page" ? scope.months : 1;
  const monthText = stepLabel(scope, -step);
  const isDisabled = Boolean(disabledProp) || !scope.canStepBackward;
  const content = children ?? createElement("span", { "aria-hidden": "true" }, "\u2039");
  const buttonProps: Record<string, unknown> = {
    type: "button",
    "aria-label": "Previous month",
    "data-part": "previous",
    "data-slot": "calendar-previous",
    ...rest,
    "aria-disabled": isDisabled ? "true" : undefined,
    "data-disabled": isDisabled ? "" : undefined,
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(event);
      if (event.defaultPrevented || isDisabled) return;
      event.preventDefault();
      scope.onStepMonth?.(-step);
    },
    children: content,
  };
  return renderElement("button", buttonProps, render as never, { month: monthText });
}

export function CalendarNext({
  children,
  render,
  onClick,
  disabled: disabledProp,
  ...rest
}: ComponentPropsWithoutRef<"button"> & {
  readonly render?: RenderProp<Record<string, unknown>, { readonly month: string }> | undefined;
}): ReactNode {
  const scope = useContext(CalendarCompoundContext);
  if (scope === null) return null;
  const step = scope.pageBy === "page" ? scope.months : 1;
  const monthText = stepLabel(scope, step);
  const isDisabled = Boolean(disabledProp) || !scope.canStepForward;
  const content = children ?? createElement("span", { "aria-hidden": "true" }, "\u203a");
  const buttonProps: Record<string, unknown> = {
    type: "button",
    "aria-label": "Next month",
    "data-part": "next",
    "data-slot": "calendar-next",
    ...rest,
    "aria-disabled": isDisabled ? "true" : undefined,
    "data-disabled": isDisabled ? "" : undefined,
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(event);
      if (event.defaultPrevented || isDisabled) return;
      event.preventDefault();
      scope.onStepMonth?.(step);
    },
    children: content,
  };
  return renderElement("button", buttonProps, render as never, { month: monthText });
}

export function CalendarHeading({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"h2">, "children"> & {
  readonly children?: ReactNode | ((heading: { readonly label: string; readonly month: number; readonly year: number }) => ReactNode);
}): ReactNode {
  const scope = useContext(CalendarCompoundContext);
  if (scope === null) {
    return CalendarParts.CalendarHeadingPart({
      children: typeof children === "function" ? undefined : children,
      ...rest,
    } as never);
  }
  const headingLabel = formatMonthHeadingText(
    scope.month,
    scope.months,
    scope.locale,
    scope.monthFormat,
  );
  const content =
    typeof children === "function"
      ? children({
          label: headingLabel,
          month: scope.month.month,
          year: scope.month.year,
        })
      : (children ?? headingLabel);
  return usePart(
    scope.handle,
    "heading",
    { "aria-live": "polite", ...rest, children: content },
    undefined,
    { tag: "h2" },
  );
}

export function CalendarMonthSelect(
  props: Omit<ComponentPropsWithoutRef<"select">, "children"> & {
    readonly render?: RenderProp<Record<string, unknown>, Record<string, unknown>> | undefined;
    readonly children?: ReactNode | ((state: { readonly options: readonly { readonly value: number; readonly label: string; readonly disabled: boolean }[]; readonly value: number }) => ReactNode);
  },
): ReactNode {
  const scope = useContext(CalendarCompoundContext);
  if (scope === null) return null;
  const { render, children, onChange, ...rest } = props;
  const months = scope.api.months();
  const handleSelectChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    onChange?.(event);
    const nextMonth = Number(event.currentTarget.value);
    if (nextMonth >= 1 && nextMonth <= 12) {
      scope.onSelectMonth?.(scope.month.year, nextMonth);
    }
  };
  const renderedOptions =
    typeof children === "function"
      ? children({ options: months, value: scope.month.month })
      : (children ??
        months.map((choice) =>
          createElement(
            "option",
            {
              key: choice.value,
              value: String(choice.value),
              disabled: choice.disabled === true ? true : undefined,
            },
            choice.label,
          ),
        ));
  if (render !== undefined) {
    const selectProps: Record<string, unknown> = {
      "data-part": "month",
      "data-slot": "calendar-month-select",
      "aria-label": "Month",
      value: String(scope.month.month),
      ...rest,
      onChange: handleSelectChange,
      children: renderedOptions,
    };
    return typeof render === "function"
      ? render(selectProps, { value: scope.month.month, options: months })
      : createElement("div", { "data-slot": "row" }, render);
  }
  return createElement(
    "select",
    {
      "data-part": "month",
      "data-slot": "calendar-month-select",
      "aria-label": "Month",
      value: String(scope.month.month),
      ...rest,
      onChange: handleSelectChange,
    },
    renderedOptions,
  );
}

export function CalendarYearSelect(
  props: Omit<ComponentPropsWithoutRef<"select">, "children"> & {
    readonly render?: RenderProp<Record<string, unknown>, Record<string, unknown>> | undefined;
    readonly children?: ReactNode | ((state: { readonly options: readonly { readonly value: number; readonly label: string; readonly disabled: boolean }[]; readonly value: number }) => ReactNode);
  },
): ReactNode {
  const scope = useContext(CalendarCompoundContext);
  if (scope === null) return null;
  const { render, children, onChange, ...rest } = props;
  const years = scope.api.years();
  const yearOptions = years.map((y) => ({ value: y, label: String(y), disabled: false }));
  const handleSelectChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    onChange?.(event);
    const nextYear = Number(event.currentTarget.value);
    if (Number.isFinite(nextYear)) {
      scope.onSelectMonth?.(nextYear, scope.month.month);
    }
  };
  const renderedOptions =
    typeof children === "function"
      ? children({ options: yearOptions, value: scope.month.year })
      : (children ??
        years.map((y) => createElement("option", { key: y, value: String(y) }, String(y))));
  if (render !== undefined) {
    const selectProps: Record<string, unknown> = {
      "data-part": "year",
      "data-slot": "calendar-year-select",
      "aria-label": "Year",
      value: String(scope.month.year),
      ...rest,
      onChange: handleSelectChange,
      children: renderedOptions,
    };
    return typeof render === "function"
      ? render(selectProps, { value: scope.month.year, options: yearOptions })
      : createElement("div", { "data-slot": "row" }, render);
  }
  return createElement(
    "select",
    {
      "data-part": "year",
      "data-slot": "calendar-year-select",
      "aria-label": "Year",
      value: String(scope.month.year),
      ...rest,
      onChange: handleSelectChange,
    },
    renderedOptions,
  );
}

function CalendarGridPrimary({
  handle,
  rest,
  content,
}: {
  handle: LooseCalendarHandle;
  rest: Record<string, unknown>;
  content: ReactNode;
}): ReactNode {
  return usePart(handle, "root", { ...rest, children: content }, undefined, { tag: "table" });
}

export function CalendarGrid({
  children,
  offset = 0,
  ...rest
}: Omit<ComponentPropsWithoutRef<"table">, "children"> & {
  readonly offset?: number | undefined;
  readonly children?:
    | ReactNode
    | ((grid: {
        readonly weekdays: readonly string[];
        readonly weeks: readonly (readonly {
          readonly date: string;
          readonly civilDate: CivilDate;
          readonly hidden: boolean;
          readonly outside: boolean;
          readonly disabled: boolean;
        }[])[];
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(CalendarCompoundContext);
  if (scope === null) {
    return CalendarParts.CalendarGridPart({
      children: typeof children === "function" ? undefined : children,
      ...rest,
    } as never);
  }
  const gridOffset = offset ?? 0;
  const targetMonth = addMonths(scope.month, gridOffset);
  const content =
    typeof children === "function"
      ? (() => {
          const rawWeeks = weeksForMonth(targetMonth, scope.weekStartsOn, scope.fixedWeeks);
          const fmt = new Intl.DateTimeFormat(scope.locale, {
            weekday: scope.weekdayFormat,
            timeZone: "UTC",
          });
          const weekdays = Array.from({ length: 7 }, (_, i) => {
            const dow = (scope.weekStartsOn + i) % 7;
            // 2024-01-07 is Sunday (dow 0)
            return fmt.format(new Date(Date.UTC(2024, 0, 7 + dow)));
          });
          const weeks = rawWeeks.map((week) =>
            week.map((cell) => ({
              date: formatISODate(cell.date),
              civilDate: cell.date,
              hidden: isHiddenCell(cell, targetMonth, gridOffset, scope),
              outside: !cell.inMonth,
              disabled: scope.isDisabled?.(cell.date) ?? false,
            })),
          );
          return children({ weekdays, weeks });
        })()
      : (children ??
        createElement(
          Fragment,
          null,
          createElement(CalendarWeekdays, null),
          createElement(CalendarWeeks, null),
        ));

  const gridAttrs = {
    "aria-label": formatMonthHeadingText(targetMonth, 1, scope.locale, "long"),
    "aria-multiselectable": scope.mode === "single" ? undefined : "true",
    ...rest,
  };
  const table =
    gridOffset === 0
      ? createElement(CalendarGridPrimary, { handle: scope.handle, rest: gridAttrs, content })
      : createElement(
          "table",
          {
            role: "grid",
            "data-part": "grid",
            "data-slot": "calendar-grid",
            ...gridAttrs,
            onKeyDown: (event: React.KeyboardEvent<HTMLTableElement>) => {
              (rest as { onKeyDown?: (event: React.KeyboardEvent<HTMLTableElement>) => void }).onKeyDown?.(event);
              if (event.defaultPrevented) return;
              const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
              if (scope.api.handleKey(event.key, { shiftKey: event.shiftKey, rtl })) {
                event.preventDefault();
              }
            },
          },
          content,
        );

  return createElement(CalendarGridContext.Provider, { value: gridOffset }, table);
}

export function CalendarWeekdays({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"thead">, "children"> & {
  readonly children?: ReactNode | ((index: number) => ReactNode);
}): ReactNode {
  const scope = useContext(CalendarCompoundContext);
  if (scope === null) return null;
  const rowContent =
    typeof children === "function"
      ? Array.from({ length: 7 }, (_, idx) => createElement(Fragment, { key: idx }, children(idx)))
      : (children ??
        Array.from({ length: 7 }, (_, idx) =>
          createElement(CalendarWeekday, { key: idx, index: idx }),
        ));
  return createElement(
    "thead",
    rest,
    createElement(
      "tr",
      { role: "row", "data-part": "weekdays", "data-slot": "calendar-weekdays" },
      rowContent,
    ),
  );
}

export function CalendarWeekday({
  children,
  index,
  ...rest
}: Omit<ComponentPropsWithoutRef<"th">, "children"> & {
  readonly index?: number | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly weekday: number; readonly label: string; readonly name: string; readonly weekend: boolean }) => ReactNode);
}): ReactNode {
  const scope = useContext(CalendarCompoundContext);
  const start = scope?.weekStartsOn ?? 0;
  const weekday = index !== undefined ? (start + index) % 7 : 0;
  const refDate = new Date(Date.UTC(2024, 0, 7 + weekday));
  const label = new Intl.DateTimeFormat(scope?.locale ?? "en-US", {
    weekday: scope?.weekdayFormat ?? "short",
    timeZone: "UTC",
  }).format(refDate);
  const name = new Intl.DateTimeFormat(scope?.locale ?? "en-US", {
    weekday: "long",
    timeZone: "UTC",
  }).format(refDate);
  const weekend = weekday === 0 || weekday === 6;
  const content =
    typeof children === "function"
      ? children({ weekday, label, name, weekend })
      : (children ??
        createElement("abbr", { title: name, ...(weekend ? { "data-weekend": "" } : {}) }, label));
  return createElement(
    "th",
    {
      scope: "col",
      role: "columnheader",
      "aria-label": name,
      "data-part": "weekday",
      "data-slot": "calendar-weekday",
      ...rest,
    },
    content,
  );
}

export function CalendarWeeks({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"tbody">, "children"> & {
  readonly children?:
    | ReactNode
    | ((cell: {
        readonly date: string;
        readonly civilDate: CivilDate;
        readonly label: string;
        readonly outside: boolean;
        readonly disabled: boolean;
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(CalendarCompoundContext);
  const gridOffset = useContext(CalendarGridContext);
  if (scope === null) return null;
  const targetMonth = addMonths(scope.month, gridOffset);
  const weeks = weeksForMonth(targetMonth, scope.weekStartsOn, scope.fixedWeeks);
  let offset = 0;
  const rows = weeks.map((week) => {
    const startOffset = offset;
    offset += week.length;
    return createElement(
      "tr",
      {
        key: `week:${formatISODate(week[0]?.date ?? targetMonth)}`,
        role: "row",
        "data-part": "week",
        "data-slot": "calendar-week",
      },
      week.map((cell, pos) => {
        const iso = formatISODate(cell.date);
        const hidden = isHiddenCell(cell, targetMonth, gridOffset, scope);
        if (hidden) {
          return createElement("td", { key: iso });
        }
        const cellDisabled = scope.isDisabled?.(cell.date) ?? false;
        const inner =
          typeof children === "function"
            ? children({
                date: iso,
                civilDate: cell.date,
                label: String(cell.date.day),
                outside: !cell.inMonth,
                disabled: cellDisabled,
              })
            : createElement(CalendarDay, { value: cell.date });
        return createElement(
          CalendarDayIndexContext.Provider,
          {
            key: iso,
            value: {
              date: cell.date,
              index: startOffset + pos,
              outside: !cell.inMonth,
              offset: gridOffset,
              disabled: cellDisabled,
            },
          },
          inner,
        );
      }),
    );
  });
  return createElement("tbody", rest, ...rows);
}

function CalendarDayPrimary({
  handle,
  attrs,
  index,
  isSelected,
}: {
  handle: LooseCalendarHandle;
  attrs: Record<string, unknown>;
  index: number;
  isSelected: boolean;
}): ReactNode {
  return usePart(
    handle,
    "day",
    attrs,
    (partProps) => {
      const cleaned = isSelected
        ? partProps
        : { ...partProps, "data-selected": undefined, "aria-selected": undefined };
      return renderElement("td", cleaned);
    },
    { index, tag: "td" },
  );
}

export function CalendarDay({
  children,
  day: dayProp,
  value: valueProp,
  onClick,
  onMouseEnter,
  onFocus,
  ...rest
}: Omit<ComponentPropsWithoutRef<"td">, "children"> & {
  readonly day?: CivilDate | undefined;
  readonly value?: CivilDate | string | undefined;
  readonly children?:
    | ReactNode
    | ((state: {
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
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(CalendarCompoundContext);
  const ctxDay = useContext(CalendarDayIndexContext);
  if (scope === null) {
    return CalendarParts.CalendarDayPart({
      children: typeof children === "function" ? undefined : children,
      ...rest,
    } as never);
  }
  const index = ctxDay?.index ?? 0;
  const gridOffset = ctxDay?.offset ?? 0;
  const date = toCivilDate(valueProp) ?? dayProp ?? ctxDay?.date;
  const iso = date ? formatISODate(date) : "";
  const label = date ? String(date.day) : "";
  const outside = ctxDay?.outside ?? false;
  const unavailable = Boolean(date && scope.isUnavailable?.(date));
  const lengthBlocked = Boolean(
    iso &&
      scope.mode === "range" &&
      scope.rangeStart &&
      !scope.rangeEnd &&
      iso !== scope.rangeStart &&
      rangeLengthBlocked(scope.rangeStart, iso, scope.minDays, scope.maxDays),
  );
  const disabled =
    (ctxDay?.disabled ?? false) || (unavailable && !scope.allowUnavailable) || lengthBlocked;
  const today = Boolean(date && scope.today && compare(date, scope.today) === 0);

  const previewTarget =
    scope.mode === "range" && scope.rangeStart && !scope.rangeEnd && scope.hoveredIso
      ? scope.hoveredIso
      : undefined;
  const effStart =
    previewTarget !== undefined && scope.rangeStart
      ? previewTarget < scope.rangeStart
        ? previewTarget
        : scope.rangeStart
      : scope.rangeStart;
  const effEnd =
    previewTarget !== undefined && scope.rangeStart
      ? previewTarget < scope.rangeStart
        ? scope.rangeStart
        : previewTarget
      : scope.rangeEnd;

  const isRangeStart = scope.mode === "range" && Boolean(effStart && iso === effStart);
  const isRangeEnd = scope.mode === "range" && Boolean(effEnd && iso === effEnd);
  const inRange =
    scope.mode === "range" &&
    Boolean(effStart && effEnd && iso > effStart && iso < effEnd);
  const selected = Boolean(iso && scope.selectedSet.has(iso));
  const isSelectedAttr = selected || isRangeStart || isRangeEnd || inRange;

  const content =
    typeof children === "function"
      ? children({
          date: iso,
          label,
          outside,
          disabled,
          selected: isSelectedAttr,
          unavailable,
          today,
          rangeStart: isRangeStart,
          rangeMiddle: inRange,
          rangeEnd: isRangeEnd,
        })
      : (children ?? label);

  const handleHover = () => {
    if (scope.mode !== "range") return;
    if (disabled || (!scope.allowUnavailable && unavailable)) {
      scope.onHoverDay?.(undefined);
    } else if (iso) {
      scope.onHoverDay?.(iso);
    }
  };

  const dayAttrs: Record<string, unknown> = {
    ...rest,
    ...(isSelectedAttr ? { "data-selected": "", "aria-selected": "true" } : {}),
    ...(isRangeStart ? { "data-range-start": "" } : {}),
    ...(isRangeEnd ? { "data-range-end": "" } : {}),
    ...(inRange ? { "data-in-range": "", "data-range-middle": "" } : {}),
    ...(unavailable ? { "data-unavailable": "" } : {}),
    ...(disabled ? { "data-disabled": "", "aria-disabled": "true" } : {}),
    ...(today ? { "data-today": "", "aria-current": "date" } : {}),
    onMouseEnter: (event: React.MouseEvent<HTMLTableCellElement>) => {
      onMouseEnter?.(event);
      handleHover();
    },
    onFocus: (event: React.FocusEvent<HTMLTableCellElement>) => {
      onFocus?.(event);
      handleHover();
    },
  };

  if (gridOffset === 0) {
    return createElement(CalendarDayPrimary, {
      handle: scope.handle,
      attrs: {
        ...dayAttrs,
        ...(onClick ? { onClick } : {}),
        children: content,
      },
      index,
      isSelected: isSelectedAttr,
    });
  }

  return createElement(
    "td",
    {
      role: "gridcell",
      "data-part": "day",
      "data-slot": "calendar-day",
      "data-date": iso,
      ...(date ? { "aria-label": dayName(date, scope.locale) } : {}),
      ...(outside ? { "data-outside": "" } : {}),
      ...(disabled ? { "data-disabled": "", "aria-disabled": "true" } : {}),
      tabIndex: -1,
      ...dayAttrs,
      onMouseDown: (event: React.MouseEvent<HTMLTableCellElement>) => {
        if (disabled) event.preventDefault();
      },
      onClick: (event: React.MouseEvent<HTMLTableCellElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented && date !== undefined) {
          scope.onSelectDay?.(date);
        }
      },
    },
    content,
  );
}

