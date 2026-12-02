// The composition surface for `Waterfall`, on the headless adapter.
//
// A root that creates the instance and publishes it, and one component per part
// the primitive describes. A host that wants the kit's whole element uses
// `Waterfall` from its wrapper; this file is for the host that places the pieces
// itself.
//
// `container` is the component's own name for the root element, so
// `WaterfallContainerPart` renders the same element `WaterfallRootPart` does — which is
// what the generated surface exported.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { waterfallPrimitive } from "@bevelo/core/primitives/waterfall";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type WaterfallRootPartProps = HeadlessRootPropsOf<typeof waterfallPrimitive>;

const parts = createParts(waterfallPrimitive, {
  root: "div",
  container: "div",
  item: "div",
  spacer: "div",
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const WaterfallRootPart = Object.assign(parts.Root, {
  displayName: "WaterfallRootPart",
}) as (props: WaterfallRootPartProps) => ReactNode;

/** The `container` part: the root element under the component's own name. */
export const WaterfallContainerPart = parts.Container;

/** The `item` part. */
export const WaterfallItemPart = parts.Item;

/** The `spacer` part: the element that carries the content height. */
export const WaterfallSpacerPart = parts.Spacer;
