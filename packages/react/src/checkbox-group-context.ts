// The context a `<CheckboxGroup>` publishes to the checkboxes inside it.
//
// Internal: not exported from any public subpath.

import { createContext } from "react";
import type { ChangeDetails } from "@bevelo/core";

export interface CheckboxGroupScope {
  readonly isChecked: (value: string) => boolean;
  readonly isParentChecked: () => boolean;
  readonly isParentIndeterminate: () => boolean;
  readonly toggleValue: (value: string, details: ChangeDetails) => void;
  readonly toggleAll: (details: ChangeDetails) => void;
  readonly disabled: boolean;
  readonly name: string | undefined;
}

export const CheckboxGroupScopeContext = createContext<CheckboxGroupScope | null>(null);
