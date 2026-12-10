/**
 * Compatibility names over Bevelo's toggle and
 * toggle group.
 */
import type { ToggleControllerApi, ToggleIcon } from "../toggle";
import { toggleGroupPrimitive, togglePrimitive } from "@bevelo/core";
import type {
  PrimitiveToggleApi,
  PrimitiveToggleGroupApi,
  PrimitiveToggleGroupOptions,
  PrimitiveToggleGroupOrientation,
  PrimitiveToggleGroupState,
  PrimitiveToggleOptions,
  PrimitiveToggleState,
  ToggleChangeReason,
  ToggleGroupChangeReason,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import { createController } from "../controller";
import type { Controller } from "../controller";

export type ToggleOptions = PrimitiveToggleOptions;
export type ToggleState = PrimitiveToggleState;
export type ToggleApi = PrimitiveToggleApi;
export type TogglePrimitive = typeof togglePrimitive;
export type TogglePressedChangeReason = ToggleChangeReason;
export type ToggleChangeOptions = {
  readonly reason?: ToggleChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type ToggleController = Controller<ToggleControllerApi>;
export type ToggleIconProps = ComponentProps<typeof ToggleIcon>;
export type ToggleIconState = PrimitiveToggleState;

export type ToggleGroupOptions = PrimitiveToggleGroupOptions;
export type ToggleGroupState = PrimitiveToggleGroupState;
export type ToggleGroupApi = PrimitiveToggleGroupApi;
export type ToggleGroupPrimitive = typeof toggleGroupPrimitive;
export type ToggleGroupOrientation = PrimitiveToggleGroupOrientation;
export type ToggleGroupValueChangeReason = ToggleGroupChangeReason;
export type ToggleGroupChangeOptions = {
  readonly reason?: ToggleGroupChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type ToggleGroupController = Controller<PrimitiveToggleGroupApi>;

/** A controller with the documented compatibility methods. */
export function createToggleController(): ToggleController {
  return createController<ToggleControllerApi>();
}
