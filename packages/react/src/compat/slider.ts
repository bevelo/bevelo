/**
 * Compatibility names over Bevelo's slider.
 */
import type { SliderApi } from "../slider";
import { sliderPrimitive } from "@bevelo/core";
import type {
  ChangeDetails,
  PrimitiveSliderOptions,
  SliderChangeReason,
} from "@bevelo/core";
import type { Controller } from "../controller";

/** The number formatting a slider accepts. */
export type NumberFormat = string | Intl.NumberFormatOptions;

export type SliderOptions = PrimitiveSliderOptions;
export type SliderPrimitive = typeof sliderPrimitive;
export type SliderValueChangeReason = SliderChangeReason;
export type SliderChangeOptions = {
  readonly reason?: SliderChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type SliderValueChangeDetails = ChangeDetails<SliderChangeReason> & {
  readonly thumb: number | null;
};
export type SliderValueCommitDetails = {
  readonly reason: SliderChangeReason;
  readonly event?: Event | undefined;
  readonly thumb: number | null;
};
export type SliderController = Controller<SliderApi>;
