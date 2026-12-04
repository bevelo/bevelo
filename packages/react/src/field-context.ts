// The context a `<Field>` publishes to the field and input parts inside it.
//
// Internal: not exported from any public subpath.

import { createContext } from "react";
import type { PrimitiveFieldApi, PrimitiveFieldOptions, PrimitiveFieldState } from "@bevelo/core";
import type { HeadlessHandle } from "./headless";

export type FieldHandleOf = HeadlessHandle<
  PrimitiveFieldOptions,
  PrimitiveFieldState,
  PrimitiveFieldApi
>;

/** Internal context publishing the enclosing `<Field>` handle to field & input parts. */
export const FieldContext = createContext<FieldHandleOf | null>(null);

/** The name a `<Field>` gives the control inside it, which submits under it unless it has its own. */
export const FieldNameContext = createContext<string | undefined>(undefined);
