/**
 * Compatibility names over Bevelo's switch.
 *
 * `SwitchThumbState` is the control's state: the thumb renders the same
 * checked, disabled and read-only facts the root does.
 */
import type { SwitchApi } from "../switch";
import { switchPrimitive } from "@bevelo/core";
import type {
  PrimitiveSwitchOptions,
  PrimitiveSwitchState,
  SwitchChangeReason,
} from "@bevelo/core";
import type { Controller } from "../controller";

export type SwitchOptions = PrimitiveSwitchOptions;
export type SwitchState = PrimitiveSwitchState;
export type SwitchThumbState = PrimitiveSwitchState;
export type SwitchCheckedChangeReason = SwitchChangeReason;
export type SwitchPrimitive = typeof switchPrimitive;
export type SwitchController = Controller<SwitchApi>;
