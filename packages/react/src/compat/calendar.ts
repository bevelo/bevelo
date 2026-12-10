// Compatibility type names for this entry.

import { calendarPrimitive } from "@bevelo/core";
import type {
  CalendarDayPartState,
  CalendarPartState,
  PrimitiveCalendarApi,
  PrimitiveCalendarOptions,
  PrimitiveCalendarState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type {
  CalendarDay,
  CalendarGrid,
  CalendarWeekday,
} from "../calendar";
import type { DateMatcher } from "../calendar-context";

export interface CalendarGridCell {
  readonly date: string;
  readonly outside: boolean;
  readonly hidden: boolean;
}

export interface CalendarSelectOption {
  readonly value: number;
  readonly label: string;
  readonly disabled: boolean;
}

export type ISODate = string;
export type ISOMonth = string;
export type DateMatchers = DateMatcher | readonly DateMatcher[];

export type CalendarAnchorChangeReason = "month-change" | "focus-change" | "imperative";
export type CalendarFocusedChangeReason = "day-press" | "list-navigation" | "imperative";
export type CalendarMonthChangeReason = "previous-press" | "next-press" | "select" | "imperative";
export type CalendarValueChangeReason = "day-press" | "imperative";
export type CalendarChangeOptions = {
  readonly reason?: CalendarValueChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type CalendarApi = PrimitiveCalendarApi;
export type CalendarController = Controller<PrimitiveCalendarApi>;
export type CalendarDayProps = ComponentProps<typeof CalendarDay>;
export type CalendarDayState = CalendarDayPartState;
export type CalendarGridProps = ComponentProps<typeof CalendarGrid>;
export type CalendarGridState = CalendarPartState;
export type CalendarHeadingState = CalendarPartState;
export type CalendarOptions = PrimitiveCalendarOptions;
export type CalendarPrimitive = typeof calendarPrimitive;
export type CalendarSelectState = CalendarPartState;
export type CalendarState = PrimitiveCalendarState;
export type CalendarStepState = CalendarPartState;
export type CalendarWeekdayProps = ComponentProps<typeof CalendarWeekday>;
export type CalendarWeekdayState = CalendarPartState;
