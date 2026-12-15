// The slots an input in an input group and the group's own clear button share.
// The input publishes what its clear action and focus do, and whether its field
// has text and is disabled, so the clear button shows only while it has work to
// do. The group owns the state; the package does not export these.

import { createContext } from "react";

/** What a text input in the group does on the group's behalf. */
export type InputGroupControl = {
  readonly clear: (event?: Event) => void;
  readonly focus: () => void;
} | null;

/** The text input's state the group's clear button reads. */
export type InputGroupInputState = {
  readonly hasText: boolean;
  readonly disabled: boolean;
};

export type InputGroupScope = {
  current: InputGroupControl;
  setInputState: (next: InputGroupInputState) => void;
};

export const InputGroupScopeContext = /* @__PURE__ */ createContext<InputGroupScope | null>(null);

export const NO_INPUT_STATE: InputGroupInputState = { hasText: false, disabled: false };

export const InputGroupInputContext = /* @__PURE__ */ createContext<InputGroupInputState>(NO_INPUT_STATE);
