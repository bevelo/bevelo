// The composition surface for `ScrollArea`: a root that publishes the instance
// and one component per part the primitive describes. A host that wants the
// kit's whole element uses `ScrollArea` from its wrapper; this file is for the
// host that places the pieces itself.
//
// Only `content` and `corner` are parts here, which is what the view-based
// component published: the viewport, the bars and the thumbs carry `data-*`
// hooks (`data-viewport`, `data-scrollbar`, `data-thumb`) rather than
// `data-part`, because a composition host that re-tags them would break the
// measurement the wrapper's ref seam performs.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { scrollAreaPrimitive } from "@ui-kit/core/primitives/scroll-area";
import type { ReactNode } from "react";
import { createParts } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export interface ScrollAreaRootProps {
  readonly [prop: string]: unknown;
  readonly children?: ReactNode;
}

const parts = createParts(scrollAreaPrimitive, {
  content: {},
  corner: {},
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const ScrollAreaRoot = Object.assign(parts.Root, { displayName: "ScrollAreaRoot" });

/** The `content` part: the wrapper inside the viewport that grows to the content. */
export const ScrollAreaContent = parts.Content;

/** The `corner` part: the square where the two bars meet. */
export const ScrollAreaCorner = parts.Corner;
