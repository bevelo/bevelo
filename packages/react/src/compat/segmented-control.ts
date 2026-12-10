/**
 * Compatibility names over Bevelo's
 * segmented control.
 */
import type { SegmentedControlItem } from "../segmented-control";
import type { SegmentedControlApi } from "../segmented-control";
import { segmentedControlPrimitive } from "@bevelo/core";
import type {
  PrimitiveSegmentedControlOptions,
  PrimitiveSegmentedControlOrientation,
  PrimitiveSegmentedControlState,
  SegmentedControlChangeReason,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";

export type SegmentedControlOptions = PrimitiveSegmentedControlOptions;
export type SegmentedControlState = PrimitiveSegmentedControlState;
export type SegmentedControlPrimitive = typeof segmentedControlPrimitive;
export type SegmentedControlOrientation = PrimitiveSegmentedControlOrientation;
export type SegmentedControlDirection = "forward" | "backward" | "none";
export type SegmentedControlIndicatorState = PrimitiveSegmentedControlState;
export type SegmentedControlItemProps = ComponentProps<
  typeof SegmentedControlItem
>;
export type SegmentedControlItemState = PrimitiveSegmentedControlState;
export type SegmentedControlValueChangeReason = SegmentedControlChangeReason;
export type SegmentedControlChangeOptions = {
  readonly reason?: SegmentedControlChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type SegmentedControlController = Controller<
  SegmentedControlApi
>;
