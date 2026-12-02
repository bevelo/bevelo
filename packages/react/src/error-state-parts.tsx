// The composition surface for `ErrorState`: a root that publishes the primitive
// and the retry and error parts. A host that wants the kit's whole element uses
// `ErrorState` from its wrapper; this file is for the host that places the
// pieces itself.
//
// `error` and the composition root are the same slot in the primitive: the
// view-based component marks its root `data-part="error"`, so both names carry
// the live region's attributes. `retry` exists only when `onRetry` is given, and
// its label is state the host can read (`{(state) => state.label}`) rather than
// content this file could render — the kernel has no content slot (plan W1-14).
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and `error-state`
// is still in its TARGETS. Plan W4-41 moves emission onto the primitive; until
// then the generator refuses to overwrite this file because it carries no
// `@generated` marker.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { errorStatePrimitive } from "@bevelo/core";
import type { PrimitiveErrorStateOptions } from "@bevelo/core";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type ErrorStateRootPartProps = HeadlessRootProps<PrimitiveErrorStateOptions> & {
  readonly children?: ReactNode;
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
