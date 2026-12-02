// The composition surface for `ErrorState` on Solid: a root that publishes the primitive
// and one component per part. A host that wants the kit's whole element uses
// `ErrorState` from its wrapper; this file is for the host that places the pieces
// itself.
//
// Every part's tag and attributes come from the primitive's own slot definitions,
// so this file never hard-codes markup the component owns. In this surface a
// content part renders when the host renders it; option-driven presence (a
// dismissible alert, a retry with a handler) stays on the slot, and the wrapper
// applies the schema's other conditions.
//
// Hand-written: it carries no `@generated` marker, so scripts/generate-parts.mjs
// leaves it alone.
//
// @experimental — may change in any minor release.

import { errorStatePrimitive } from "@bevelo/core";
import type { PrimitiveErrorStateOptions } from "@bevelo/core";
import type { JSX } from "solid-js";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type ErrorStateRootPartProps = HeadlessRootProps<PrimitiveErrorStateOptions> & {
  readonly children?: JSX.Element;
};

const parts = createParts(errorStatePrimitive, {
  retry: {},
  error: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const ErrorStateRootPart = parts.Root;

export const {
  Retry: ErrorStateRetryPart,
  Error: ErrorStateErrorPart,
} = parts;
/** The `retry` part. */
/** The `error` part. */
