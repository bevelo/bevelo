// The context a `<Field>` publishes to the parts rendered inside it.
//
// Internal: not exported from any public subpath.

import { createContext } from "solid-js";
import type { PrimitiveFieldApi, PrimitiveFieldOptions, PrimitiveFieldState } from "@bevelo/core";
import type { HeadlessHandle } from "./headless";

export type FieldHandle = HeadlessHandle<PrimitiveFieldOptions, PrimitiveFieldState, PrimitiveFieldApi>;

export const FieldContext = createContext<FieldHandle | undefined>(undefined);
