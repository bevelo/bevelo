// The composition surface for `TokenInput` on Solid, on the headless primitive.
// `TokenInputRootPart` creates the instance and publishes it; every part reads it
// from context. Repeated tokens and options name their position with `index`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { JSX } from "solid-js";
import { tokenInputPrimitive } from "@bevelo/core/primitives/token-input";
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
export type TokenInputRootPartProps = {
  readonly [key: string]: unknown;
  readonly children?: JSX.Element;
};

export const TokenInputRootPart = parts.Root;
export const TokenInputInputPart = parts.Input;
export const TokenInputChipsPart = parts.Chips;
export const TokenInputInputTokenPart = parts.InputToken;
export const TokenInputInputTokenRemovePart = parts.InputTokenRemove;
export const TokenInputInputEditorPart = parts.InputEditor;
export const TokenInputListboxPart = parts.Listbox;
export const TokenInputOptionPart = parts.Option;
