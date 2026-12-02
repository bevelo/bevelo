// The composition surface for `EmptyState` on Solid: a root that publishes the primitive
// and one component per part. A host that wants the kit's whole element uses
// `EmptyState` from its wrapper; this file is for the host that places the pieces
// itself.
//
// Every part's tag and attributes come from the primitive's own slot definitions,
// so this file never hard-codes markup the component owns. In this surface a
// content part renders when the host renders it; option-driven presence (a
// dismissible alert, a retry with a handler) stays on the slot, and the wrapper
// applies the schema's other conditions.
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and `empty-state` is
// still in its TARGETS. Plan W4-41 moves emission onto the primitive; until then
// the generator refuses to overwrite this file because it carries no
// `@generated` marker.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { emptyStatePrimitive } from "@bevelo/core";
import type { PrimitiveEmptyStateOptions } from "@bevelo/core";
import type { JSX } from "solid-js";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type EmptyStateRootPartProps = HeadlessRootProps<PrimitiveEmptyStateOptions> & {
  readonly children?: JSX.Element;
};

const parts = createParts(emptyStatePrimitive, {
  icon: {},
  title: {},
  description: {},
  action: {},
  empty: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const EmptyStateRootPart = parts.Root;

export const {
  Icon: EmptyStateIconPart,
  Title: EmptyStateTitlePart,
  Description: EmptyStateDescriptionPart,
  Action: EmptyStateActionPart,
  Empty: EmptyStateEmptyPart,
} = parts;
/** The `icon` part. */
/** The `title` part. */
/** The `description` part. */
/** The `action` part. */
/** The `empty` part. */
