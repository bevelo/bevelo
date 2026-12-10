/**
 * Compatibility names over Bevelo's number input.
 */
import type { NumberInputApi } from "../number-input";
import { numberInputPrimitive } from "@bevelo/core";
import type {
  NumberInputChangeReason,
  PrimitiveNumberInputOptions,
} from "@bevelo/core";
import type { Controller } from "../controller";

export type NumberInputOptions = PrimitiveNumberInputOptions;
export type NumberInputPrimitive = typeof numberInputPrimitive;
export type NumberInputValueChangeReason = NumberInputChangeReason;
export type NumberInputChangeOptions = {
  readonly reason?: NumberInputChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type NumberInputController = Controller<NumberInputApi>;
