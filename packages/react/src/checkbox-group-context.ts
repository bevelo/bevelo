import { createContext } from "react";

export interface CheckboxGroupScope {
  readonly isChecked: (value: string) => boolean;
  readonly isParentChecked: () => boolean;
  readonly isParentIndeterminate: () => boolean;
  readonly toggleValue: (value: string) => void;
  readonly toggleAll: () => void;
  readonly disabled: boolean;
  readonly name: string | undefined;
}

export const CheckboxGroupScopeContext = createContext<CheckboxGroupScope | null>(null);
