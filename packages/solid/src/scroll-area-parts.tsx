// The composition surface for `ScrollArea` on Solid: `ScrollAreaRoot` creates the
// instance and provides it; each part borrows the instance's attributes onto the
// host's element through `createParts`.
//
// Only `content` and `corner` are parts here, which is what the view-based
// component published: the viewport, the bars and the thumbs carry `data-*`
// hooks rather than `data-part`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { scrollAreaPrimitive } from "@ui-kit/core/primitives/scroll-area";
import type { JSX } from "solid-js";
import { createParts } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export interface ScrollAreaRootProps {
  readonly [prop: string]: unknown;
  readonly children?: JSX.Element;
}

const parts = createParts(scrollAreaPrimitive, {
  content: {},
  corner: {},
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const ScrollAreaRoot = parts.Root;

/** The `content` part: the wrapper inside the viewport. */
export const ScrollAreaContent = parts.Content;

/** The `corner` part: the square where the two bars meet. */
export const ScrollAreaCorner = parts.Corner;
