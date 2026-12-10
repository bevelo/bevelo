// Compatibility type names for this entry.

import { dateInputPrimitive } from "@bevelo/core";
import type {
  DateInputPartState,
  PrimitiveDateInputApi,
  PrimitiveDateInputOptions,
  PrimitiveDateInputState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type { DateInputApi, DateInputSegment, DateSegmentData } from "../date-input";
import type { DateMatcher } from "../calendar-context";
import type { SegmentChangeReason } from "../segmented-input";

export type DateInputGranularity = "day" | "hour" | "minute" | "second";
export type DateInputSegmentType =
  | "year"
  | "month"
  | "day"
  | "hour"
  | "minute"
  | "second"
  | "dayPeriod"
  | "literal";
export type HourCycle = 12 | 24;
export type DateInputValueChangeReason = SegmentChangeReason;
export type DateInputSegmentData = DateSegmentData;
export type DateInputSegmentProps = ComponentProps<typeof DateInputSegment>;
export type DateInputSegmentState = DateInputPartState;
export type DateInputController = Controller<DateInputApi>;
export type DateInputOptions = PrimitiveDateInputOptions;
export type DateInputPrimitive = typeof dateInputPrimitive;
export type DateInputState = PrimitiveDateInputState;
export type DateMatchers = DateMatcher | readonly DateMatcher[];

export type { DateMatcher, PrimitiveDateInputApi };
