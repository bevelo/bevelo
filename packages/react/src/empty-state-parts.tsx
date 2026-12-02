// The composition surface for `EmptyState`: a root that publishes the primitive
// and one component per part. A host that wants the kit's whole element uses
// `EmptyState` from its wrapper; this file is for the host that places the
// pieces itself.
//
// The title's tag follows `headingLevel` because it is read from the primitive's
// slot definition on every render, not pinned in this file. A part the primitive
// omits for the current options (no title, no description, no icon, no action)
// renders nothing.
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and `empty-state`
// is still in its TARGETS. Plan W4-41 moves emission onto the primitive; until
// then the generator refuses to overwrite this file because it carries no
// `@generated` marker.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { emptyStatePrimitive } from "@bevelo/core";
import type { PrimitiveEmptyStateOptions } from "@bevelo/core";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type EmptyStateRootPartProps = HeadlessRootProps<PrimitiveEmptyStateOptions> & {
  readonly children?: ReactNode;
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
