/**
 * Compatibility names over Bevelo's button.
 */
import { buttonPrimitive } from "@bevelo/core";
import type {
  ChangeSource,
  PrimitiveButtonApi,
  PrimitiveButtonOptions,
  PrimitiveButtonState,
} from "@bevelo/core";

export type ButtonActionDetails = { readonly source: ChangeSource };
export type ButtonOptions = PrimitiveButtonOptions;
export type ButtonState = PrimitiveButtonState;
export type ButtonApi = PrimitiveButtonApi;
export type ButtonPrimitive = typeof buttonPrimitive;
