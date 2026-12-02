// The composition surface for `ScrollArea` on Solid: `ScrollAreaRootPart` creates the
// instance and provides it; each part borrows the instance's attributes onto the
// host's element through `createParts`.
//
// Only `content` and `corner` are parts here, which is what the view-based
// component published: the viewport, the bars and the thumbs carry `data-*`
// hooks rather than `data-part`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { scrollAreaPrimitive } from "@bevelo/core/primitives/scroll-area";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type ScrollAreaRootPartProps = HeadlessRootPropsOf<typeof scrollAreaPrimitive>;

const parts = createParts(scrollAreaPrimitive, {
  content: {},
  corner: {},
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const ScrollAreaRootPart = parts.Root;

/** The `content` part: the wrapper inside the viewport. */
export const ScrollAreaContentPart = parts.Content;

/** The `corner` part: the square where the two bars meet. */
export const ScrollAreaCornerPart = parts.Corner;
