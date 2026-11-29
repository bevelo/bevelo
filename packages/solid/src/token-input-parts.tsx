// The composition surface for `TokenInput` on Solid, on the headless primitive.
// `TokenInputRoot` creates the instance and publishes it; every part reads it
// from context. Repeated tokens and options name their position with `index`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { JSX } from "solid-js";
import { tokenInputPrimitive } from "@ui-kit/core/primitives/token-input";
import { createParts } from "./headless";

const parts = createParts(tokenInputPrimitive, {
  root: "div",
  input: "div",
  chips: "div",
  "input-token": "span",
  "input-token-remove": "button",
  "input-editor": "input",
  listbox: "ul",
  option: "li",
});

/** Props for the composition root: the component's props, plus children. */
export type TokenInputRootProps = {
  readonly [key: string]: unknown;
  readonly children?: JSX.Element;
};

export const TokenInputRoot = parts.Root;
export const TokenInputInput = parts.Input;
export const TokenInputChips = parts.Chips;
export const TokenInputInputToken = parts.InputToken;
export const TokenInputInputTokenRemove = parts.InputTokenRemove;
export const TokenInputInputEditor = parts.InputEditor;
export const TokenInputListbox = parts.Listbox;
export const TokenInputOption = parts.Option;
