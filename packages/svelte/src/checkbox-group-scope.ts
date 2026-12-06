// The context a compound `CheckboxGroup` gives the checkboxes in its children.
//
// Internal: not exported from any public subpath.

import type { CheckboxGroupParentState } from "@bevelo/core";
import { createContextScope } from "./headless.svelte.js";

/** What a `Checkbox` inside a compound `CheckboxGroup` reads and writes. */
export interface CheckboxGroupScope {
  isChecked(id: string): boolean;
  parentState(): CheckboxGroupParentState;
  toggle(id: string): void;
  toggleAll(): void;
  disabled(): boolean;
  name(): string | undefined;
}

export const [setCheckboxGroupScope, getCheckboxGroupScope] =
  createContextScope<CheckboxGroupScope>("checkbox-group-scope");
