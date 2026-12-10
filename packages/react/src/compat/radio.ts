/**
 * Compatibility names over Bevelo's radio group.
 */
import type { RadioIndicator } from "../radio";
import { radioPrimitive } from "@bevelo/core";
import type {
  PrimitiveRadioApi,
  PrimitiveRadioOptions,
  PrimitiveRadioState,
  RadioChangeReason,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";

export type RadioGroupOptions = PrimitiveRadioOptions;
export type RadioGroupState = PrimitiveRadioState;
export type RadioGroupApi = PrimitiveRadioApi;
export type RadioGroupPrimitive = typeof radioPrimitive;
export type RadioGroupValueChangeReason = RadioChangeReason;
export type RadioState = PrimitiveRadioState;
export type RadioIndicatorState = PrimitiveRadioState;
export type RadioIndicatorProps = ComponentProps<typeof RadioIndicator>;
export type RadioGroupChangeOptions = {
  readonly reason?: RadioChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type RadioGroupController = Controller<PrimitiveRadioApi>;
