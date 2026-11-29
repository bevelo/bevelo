// The composition surface for `Waterfall` on Solid, on the headless adapter.
//
// `WaterfallRoot` creates the instance and provides it; each part renders the
// primitive's own attributes onto the host's element through `createParts`. A host
// that wants the kit's whole element uses `Waterfall` from its wrapper.
//
// `container` is the component's own name for the root element, so
// `WaterfallContainer` renders the same element `WaterfallRoot` does — which is
// what the generated surface exported.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { waterfallPrimitive } from "@ui-kit/core/primitives/waterfall";
import type { JSX } from "solid-js";
import { createParts } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export interface WaterfallRootProps {
  readonly [prop: string]: unknown;
  readonly children?: JSX.Element;
}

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
export const WaterfallRoot = parts.Root;

/** The `container` part: the root element under the component's own name. */
export const WaterfallContainer = parts.Container;

/** The `item` part. */
export const WaterfallItem = parts.Item;

/** The `spacer` part: the element that carries the content height. */
export const WaterfallSpacer = parts.Spacer;
