// Compatibility type names for this entry.

import { timeInputPrimitive } from "@bevelo/core";
import type {
  PrimitiveTimeInputApi,
  PrimitiveTimeInputOptions,
  PrimitiveTimeInputState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type { DateInputSegment } from "../date-input";
import type { SegmentChangeReason } from "../segmented-input";

export interface TimeInputApi {
  getValue(): string | null;
  setValue(value: string | null, options?: TimeInputChangeOptions): boolean;
  clear(options?: TimeInputChangeOptions): boolean;
  focus(segment?: string): void;
}

export interface TimeInputSegmentData {
  readonly key: string;
  readonly type: TimeInputSegmentType;
  readonly text: string;
  readonly value: number | null;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly placeholder: string;
}

export type TimeInputSegmentType =
  | "hour"
  | "minute"
  | "second"
  | "dayPeriod"
  | "literal";
export type TimeInputGranularity = "hour" | "minute" | "second";
export type TimeInputValueChangeReason = SegmentChangeReason;
export type HourCycle = 12 | 24;
export type TimeInputChangeOptions = {
  readonly reason?: TimeInputValueChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type TimeInputController = Controller<TimeInputApi>;
export type TimeInputOptions = PrimitiveTimeInputOptions;
export type TimeInputPrimitive = typeof timeInputPrimitive;
export type TimeInputState = PrimitiveTimeInputState;
export type TimeInputSegmentProps = ComponentProps<typeof DateInputSegment>;
export type TimeInputSegmentState = TimeInputState;

export type { PrimitiveTimeInputApi };
