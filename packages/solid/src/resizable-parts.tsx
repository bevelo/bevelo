// The composition surface for `Resizable` on Solid: `ResizableRootPart` creates the
// instance and provides it; each part is the primitive's element.
//
// `ResizableSurfacePart` is the root under its `surface` part name: the group is
// the root element, so a composed surface and a composed root are the same node.
// `ResizablePanelPart` and `ResizableHandlePart` are repeated parts and take
// `index`.
//
// Hand-written: it carries no `@generated` marker, so scripts/generate-parts.mjs
// leaves it alone.
//
// @experimental — may change in any minor release.

import { resizablePrimitive } from "@bevelo/core/primitives/resizable";
import { createParts } from "./headless";

const parts = createParts(resizablePrimitive, {
  panel: {},
  handle: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const ResizableRootPart = parts.Root;

/** The `panel` part; address one with `index`. */
export const ResizablePanelPart = parts.Panel;

/** The `handle` part; address one with `index`. */
export const ResizableHandlePart = parts.Handle;

/** The root element under its `surface` part name. */
export const ResizableSurfacePart = parts.Root;
