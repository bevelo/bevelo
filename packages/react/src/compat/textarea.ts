/**
 * Compatibility names over Bevelo's textarea.
 * The input and the textarea share one entry, so this one also
 * carries the input's names.
 */
import type { InputApi } from "../input";
import type { InputProps as InputOwnProps } from "../input";
import { inputGroupPrimitive, inputPrimitive, textareaPrimitive } from "@bevelo/core";
import type {
  InputChangeReason,
  PrimitiveInputGroupOptions,
  PrimitiveInputGroupState,
  PrimitiveInputOptions,
  PrimitiveInputState,
  PrimitiveTextareaOptions,
  PrimitiveTextareaState,
} from "@bevelo/core";
import type { Controller } from "../controller";

export type InputOptions = PrimitiveInputOptions;
export type InputProps = InputOwnProps;
export type InputState = PrimitiveInputState;
export type InputPrimitive = typeof inputPrimitive;
export type InputValueChangeReason = InputChangeReason;
export type InputController = Controller<InputApi>;
export type InputGroupOptions = PrimitiveInputGroupOptions;
export type InputGroupState = PrimitiveInputGroupState;
export type InputGroupPrimitive = typeof inputGroupPrimitive;
export type TextareaOptions = PrimitiveTextareaOptions;
export type TextareaState = PrimitiveTextareaState;
export type TextareaPrimitive = typeof textareaPrimitive;
export type TextareaSubmitDetails = { readonly event?: Event | undefined };
