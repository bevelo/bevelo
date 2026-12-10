// Compatibility type names for this entry.

import { datePickerPrimitive } from "@bevelo/core";
import type {
  DatePickerOpenChangeReason as CoreDatePickerOpenChangeReason,
  DatePickerPartState,
  DatePickerValueChangeReason as CoreDatePickerValueChangeReason,
  PrimitiveDatePickerApi,
  PrimitiveDatePickerOptions,
  PrimitiveDatePickerState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type {
  DatePickerApi,
  DatePickerContent,
  DatePickerInput,
  DatePickerPreset,
} from "../date-picker";

export type {
  CalendarDayState,
  CalendarGridCell,
  CalendarGridState,
  CalendarHeadingState,
  CalendarSelectOption,
  CalendarSelectState,
  CalendarStepState,
  CalendarWeekdayState,
  DateMatchers,
  ISOMonth,
} from "./calendar";

export type { DateMatcher } from "../calendar";

export type DatePickerChangeOptions = {
  readonly reason?: DatePickerValueChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type DatePickerClearState = DatePickerPartState;
export type DatePickerContentProps = ComponentProps<typeof DatePickerContent>;
export type DatePickerContentState = DatePickerPartState;
export type DatePickerController = Controller<DatePickerApi>;
export type DatePickerDismissReason = "escape-key" | "outside-press" | "back" | "trigger-press";
export type DatePickerHintState = DatePickerPartState;
export type DatePickerInputProps = ComponentProps<typeof DatePickerInput>;
export type DatePickerInputState = DatePickerPartState;
export type DatePickerMode = "single" | "range";
export type DatePickerMonthChangeReason = "previous-press" | "next-press" | "select" | "imperative";
export type DatePickerOpenChangeReason = CoreDatePickerOpenChangeReason;
export type DatePickerOptions = PrimitiveDatePickerOptions;
export type DatePickerPresetProps = ComponentProps<typeof DatePickerPreset>;
export type DatePickerPresetState = DatePickerPartState;
export type DatePickerPrimitive = typeof datePickerPrimitive;
export type DatePickerState = PrimitiveDatePickerState;
export type DatePickerTriggerState = DatePickerPartState;
export type DatePickerValueChangeReason = CoreDatePickerValueChangeReason;

export type { PrimitiveDatePickerApi };
