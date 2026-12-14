// The calendar context that lets both <Calendar> and <DatePickerContent> drive
// the same <CalendarGrid>, <CalendarWeekdays>, <CalendarWeekday>,
// <CalendarWeeks>, <CalendarDay>, <CalendarHeading>, <CalendarPrevious> and
// <CalendarNext> parts without nesting a duplicate wrapper.
//
// Internal: not exported from any public subpath.

import { createContext } from "react";
import type { PrimitiveCalendarApi } from "@bevelo/core";
import { addDays, compare, dayOfWeek, differenceInDays, parseDate, type CivilDate } from "@bevelo/date";
import type { HeadlessHandle } from "./headless";

export type CalendarMode = "single" | "range" | "multiple";

export type DateMatcher =
  | CivilDate
  | string
  | ((date: CivilDate) => boolean)
  | {
      readonly from?: CivilDate | string | undefined;
      readonly to?: CivilDate | string | undefined;
      readonly before?: CivilDate | string | undefined;
      readonly after?: CivilDate | string | undefined;
      readonly weekday?: readonly number[] | undefined;
    };

/** Parses an ISO date string or passes through a CivilDate. */
export function toCivilDate(input: CivilDate | string | null | undefined): CivilDate | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== "string") return input;
  const parsed = parseDate(input);
  if (parsed) return parsed;
  if (/^\d{4}-\d{2}$/.test(input)) {
    const [y, m] = input.split("-").map(Number);
    return y && m ? { year: y, month: m, day: 1 } : undefined;
  }
  return undefined;
}

/** Evaluates a DateMatcher (or list of matchers) against a civil date. */
export function matchesDate(
  date: CivilDate,
  matcher: DateMatcher | readonly DateMatcher[] | undefined,
): boolean {
  if (matcher === undefined) return false;
  if (Array.isArray(matcher)) {
    return matcher.some((entry) => matchesDate(date, entry));
  }
  if (typeof matcher === "function") {
    return matcher(date);
  }
  if (typeof matcher === "string") {
    const target = toCivilDate(matcher);
    return target !== undefined && compare(date, target) === 0;
  }
  if (typeof matcher === "object" && matcher !== null) {
    if ("year" in matcher) {
      return compare(date, matcher as CivilDate) === 0;
    }
    const obj = matcher as {
      from?: CivilDate | string;
      to?: CivilDate | string;
      before?: CivilDate | string;
      after?: CivilDate | string;
      weekday?: readonly number[];
    };
    if (obj.weekday !== undefined) {
      return obj.weekday.includes(dayOfWeek(date));
    }
    if (obj.before !== undefined) {
      const target = toCivilDate(obj.before);
      if (target !== undefined && compare(date, target) < 0) return true;
    }
    if (obj.after !== undefined) {
      const target = toCivilDate(obj.after);
      if (target !== undefined && compare(date, target) > 0) return true;
    }
    if (obj.from !== undefined || obj.to !== undefined) {
      const from = obj.from === undefined ? undefined : toCivilDate(obj.from);
      const to = obj.to === undefined ? undefined : toCivilDate(obj.to);
      const geFrom = from === undefined || compare(date, from) >= 0;
      const leTo = to === undefined || compare(date, to) <= 0;
      return geFrom && leTo;
    }
  }
  return false;
}

export function rangeHasUnavailable(
  start: CivilDate,
  end: CivilDate,
  isUnavailable: ((date: CivilDate) => boolean) | undefined,
  isDisabled: ((date: CivilDate) => boolean) | undefined,
  allowUnavailable: boolean,
): boolean {
  let cur = compare(start, end) <= 0 ? start : end;
  const stop = compare(start, end) <= 0 ? end : start;
  let guard = 0;
  while (compare(cur, stop) <= 0 && guard < 4000) {
    if (isDisabled?.(cur) || (!allowUnavailable && isUnavailable?.(cur))) {
      return true;
    }
    cur = addDays(cur, 1);
    guard += 1;
  }
  return false;
}

export type LooseCalendarHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

export interface CalendarCompoundScope {
  readonly handle: LooseCalendarHandle;
  readonly api: PrimitiveCalendarApi;
  readonly month: CivilDate;
  readonly locale: string;
  readonly weekStartsOn: number;
  readonly showOutsideDays: boolean;
  readonly fixedWeeks: boolean;
  readonly months: number;
  readonly pageBy: "month" | "page";
  readonly monthFormat: "long" | "short" | "numeric";
  readonly weekdayFormat: "narrow" | "short" | "long";
  readonly mode: CalendarMode;
  readonly allowUnavailable?: boolean | undefined;
  /** A range's fewest and most days, which block days around a range's first press. */
  readonly minDays?: number | undefined;
  readonly maxDays?: number | undefined;
  readonly selectedSet: ReadonlySet<string>;
  readonly rangeStart?: string | undefined;
  readonly rangeEnd?: string | undefined;
  readonly hoveredIso?: string | undefined;
  readonly today?: CivilDate | undefined;
  readonly canStepBackward: boolean;
  readonly canStepForward: boolean;
  readonly isUnavailable?: ((date: CivilDate) => boolean) | undefined;
  readonly isDisabled?: ((date: CivilDate) => boolean) | undefined;
  readonly onStepMonth?: ((delta: number) => void) | undefined;
  readonly onSelectDay?: ((date: CivilDate) => void) | undefined;
  readonly onHoverDay?: ((iso: string | undefined) => void) | undefined;
  readonly onSelectMonth?: ((year: number, month: number) => void) | undefined;
}

export function civilDateKey(input: CivilDate | string | null | undefined): string {
  if (input === null || input === undefined) return "";
  return typeof input === "string" ? input : `${input.year}-${input.month}-${input.day}`;
}

export function civilDayCount(start: CivilDate | string, end: CivilDate | string): number {
  const s = typeof start === "string" ? parseDate(start) : start;
  const e = typeof end === "string" ? parseDate(end) : end;
  if (!s || !e) return NaN;
  return Math.abs(differenceInDays(s, e)) + 1;
}

export const CalendarCompoundContext = /* @__PURE__ */ createContext<CalendarCompoundScope | null>(null);
export const CalendarGridContext = /* @__PURE__ */ createContext<number>(0);
export const CalendarDayIndexContext = /* @__PURE__ */ createContext<{
  readonly date: CivilDate;
  readonly index: number;
  readonly outside: boolean;
  readonly offset: number;
  readonly disabled: boolean;
} | null>(null);
