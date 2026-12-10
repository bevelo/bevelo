/**
 * Compatibility names over Bevelo's
 * password input.
 */
import type { PasswordInputApi } from "../password-input";
import { passwordInputPrimitive } from "@bevelo/core";
import type {
  InputChangeReason,
  PasswordVisibleChangeReason,
  PrimitivePasswordInputOptions,
  PrimitivePasswordInputState,
} from "@bevelo/core";
import type { Controller } from "../controller";

export type PasswordInputOptions = PrimitivePasswordInputOptions;
export type PasswordInputState = PrimitivePasswordInputState;
export type PasswordInputPrimitive = typeof passwordInputPrimitive;
export type PasswordInputVisibleChangeReason = PasswordVisibleChangeReason;
export type PasswordInputController = Controller<PasswordInputApi>;
export type InputValueChangeReason = InputChangeReason;
