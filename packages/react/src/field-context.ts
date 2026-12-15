// The context a `<Field>` publishes to the field and input parts inside it.
//
// Internal: not exported from any public subpath.

import { createContext, useContext } from "react";
import type { PrimitiveFieldApi, PrimitiveFieldOptions, PrimitiveFieldState } from "@bevelo/core";
import type { HeadlessHandle } from "./headless";

export type FieldHandleOf = HeadlessHandle<
  PrimitiveFieldOptions,
  PrimitiveFieldState,
  PrimitiveFieldApi
>;

/** Internal context publishing the enclosing `<Field>` handle to field & input parts. */
export const FieldContext = /* @__PURE__ */ createContext<FieldHandleOf | null>(null);

/** The name a `<Field>` gives the control inside it, which submits under it unless it has its own. */
export const FieldNameContext = /* @__PURE__ */ createContext<string | undefined>(undefined);

export function useFieldBinding(name: string | undefined, disabled: boolean | undefined): {
  readonly field: FieldHandleOf | null;
  readonly name: string | undefined;
  readonly disabled: boolean | undefined;
  readonly controlId: string | undefined;
} {
  const field = useContext(FieldContext);
  const fieldName = useContext(FieldNameContext);
  const fieldState = field?.state as { readonly disabled?: boolean } | undefined;
  return {
    field,
    name: name ?? fieldName,
    disabled: disabled ?? (fieldState?.disabled === true ? true : undefined),
    controlId: field?.api.controlId(),
  };
}
