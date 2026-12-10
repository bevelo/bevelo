/**
 * Compatibility names over Bevelo's toolbar.
 */
import type { ToolbarApi } from "../toolbar";
import { toolbarPrimitive } from "@bevelo/core";
import type {
  PrimitiveToolbarOptions,
  PrimitiveToolbarState,
} from "@bevelo/core";
import type { Controller } from "../controller";

export type ToolbarOrientation = "horizontal" | "vertical";
export type ToolbarOptions = PrimitiveToolbarOptions;
export type ToolbarState = PrimitiveToolbarState;
export type ToolbarPrimitive = typeof toolbarPrimitive;
export type ToolbarController = Controller<ToolbarApi>;
export type ToolbarButtonState = {
  readonly disabled: boolean;
  readonly orientation: ToolbarOrientation;
};
export type ToolbarLinkState = ToolbarButtonState;
export type ToolbarInputState = ToolbarButtonState;
export type ToolbarGroupState = {
  readonly disabled: boolean;
  readonly orientation: ToolbarOrientation;
};
