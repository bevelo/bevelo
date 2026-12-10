/**
 * Compatibility names over Bevelo's checkbox and
 * checkbox group.
 *
 * `CheckboxIndicatorProps` is the indicator part's React props, so a custom
 * part written against the compatibility type still compiles.
 */
import { checkboxGroupPrimitive, checkboxPrimitive } from "@bevelo/core";
import type {
  CheckboxChangeReason,
  CheckboxGroupChangeReason,
  PrimitiveCheckboxApi,
  PrimitiveCheckboxGroupApi,
  PrimitiveCheckboxGroupOptions,
  PrimitiveCheckboxGroupState,
  PrimitiveCheckboxOptions,
  PrimitiveCheckboxState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { CheckboxIndicator, CheckboxControllerApi, CheckedState } from "../checkbox";
import type { CheckboxGroupControllerApi } from "../checkbox-group";
import { createController } from "../controller";
import type { Controller } from "../controller";

export type { CheckedState };

export type CheckboxOptions = PrimitiveCheckboxOptions;
export type CheckboxState = PrimitiveCheckboxState;
export type CheckboxApi = PrimitiveCheckboxApi;
export type CheckboxPrimitive = typeof checkboxPrimitive;
export type CheckboxCheckedChangeReason = CheckboxChangeReason;
export type CheckboxChangeOptions = {
  readonly reason?: CheckboxChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type CheckboxController = Controller<CheckboxControllerApi>;
export type CheckboxIndicatorProps = ComponentProps<typeof CheckboxIndicator>;
export type CheckboxIndicatorState = PrimitiveCheckboxState;

export type CheckboxGroupOptions = PrimitiveCheckboxGroupOptions;
export type CheckboxGroupState = PrimitiveCheckboxGroupState;
export type CheckboxGroupApi = PrimitiveCheckboxGroupApi;
export type CheckboxGroupPrimitive = typeof checkboxGroupPrimitive;
export type CheckboxGroupValueChangeReason = CheckboxGroupChangeReason;
export type CheckboxGroupChangeOptions = {
  readonly reason?: CheckboxGroupChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type CheckboxGroupController = Controller<CheckboxGroupControllerApi>;

/** A controller with the documented compatibility methods. */
export function createCheckboxController(): CheckboxController {
  return createController<CheckboxControllerApi>();
}

/** A group controller with the documented compatibility methods. */
export function createCheckboxGroupController(): CheckboxGroupController {
  return createController<CheckboxGroupControllerApi>();
}
