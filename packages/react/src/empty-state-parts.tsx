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
// Hand-written: it carries no `@generated` marker, so scripts/generate-parts.mjs
// leaves it alone.
//
// @experimental — may change in any minor release.

import { emptyStatePrimitive } from "@bevelo/core";
import type { PrimitiveEmptyStateOptions } from "@bevelo/core";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type EmptyStateRootPartProps = HeadlessRootProps<PrimitiveEmptyStateOptions> & {
  readonly children?: ReactNode;
};

const parts = /* @__PURE__ */ createParts(emptyStatePrimitive, {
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
