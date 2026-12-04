// The injection key a `<Field>` provides to the parts rendered inside it.
//
// Internal: not exported from any public subpath.

import type { InjectionKey } from "vue";
import type { PrimitiveFieldApi, PrimitiveFieldOptions, PrimitiveFieldState } from "@bevelo/core";
import type { HeadlessHandle } from "./headless";

export type FieldHandle = HeadlessHandle<PrimitiveFieldOptions, PrimitiveFieldState, PrimitiveFieldApi>;

export const fieldKey: InjectionKey<FieldHandle> = Symbol("bevelo-field");
