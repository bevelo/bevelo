// Compatibility type names for this entry.

import { colorPickerPrimitive } from "@bevelo/core/primitives/color-picker";
import type {
  ColorPickerChannel,
  ColorPickerSpace as CoreColorPickerSpace,
  PrimitiveColorPickerApi,
  PrimitiveColorPickerChangeDetails,
  PrimitiveColorPickerChangeReason,
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerState,
} from "@bevelo/core/primitives/color-picker";
import type { Color, ColorFormat, ColorGamut } from "@bevelo/core";
import type { Controller } from "../controller";

export type ColorPickerChangeOptions = {
  readonly reason?: PrimitiveColorPickerChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type ColorPickerController = Controller<PrimitiveColorPickerApi>;
export type ColorPickerOptions = PrimitiveColorPickerOptions;
export type ColorPickerPrimitive = typeof colorPickerPrimitive;
export type ColorPickerState = PrimitiveColorPickerState;
export type ColorPickerSliderState = PrimitiveColorPickerState;
export type ColorPickerSwatchItemState = PrimitiveColorPickerState;
export type ColorPickerValueChangeDetails = PrimitiveColorPickerChangeDetails;
export type ColorPickerValueChangeReason = PrimitiveColorPickerChangeReason;
export type ColorPickerValueCommitDetails = PrimitiveColorPickerChangeDetails;

export type { Color, ColorFormat, ColorGamut };
export type ColorChannel = ColorPickerChannel["key"] | "alpha";
export type ColorPickerSpace = CoreColorPickerSpace;
