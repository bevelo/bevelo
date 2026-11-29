// The composition surface for `Collapsible` on the headless primitive.
//
// `CollapsibleRoot` creates the instance and publishes it; `CollapsibleSurface`,
// `CollapsibleTrigger` and `CollapsiblePanel` read it from context and borrow the
// component's own attributes and listeners onto the host's elements.
//
// It replaces the generated file: the generator reads `data-part` from the
// view-based component and emits the old projection layer, and the headless
// surface is hand-written until the generator learns about it (plan W4-41).
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { JSX } from "solid-js";
import { collapsiblePrimitive } from "@ui-kit/core";
import { createParts } from "./headless";

const parts = createParts(collapsiblePrimitive, {
  root: "div",
  // The component's own name for the root element: the exported
  // `CollapsibleSurface` is the same element as `CollapsibleRoot` renders.
  collapsible: "div",
  trigger: "button",
  panel: "div",
});

/** Props for the composition root: the whole component's props, plus children. */
export type CollapsibleRootProps = {
  children?: JSX.Element;
  readonly [key: string]: unknown;
};

/** The composition root: it creates the instance and renders the primitive's root. */
export const CollapsibleRoot = parts.Root as unknown as (
  props: CollapsibleRootProps,
) => JSX.Element;

/** The `collapsible` part: the root element under the component's own name. */
export const CollapsibleSurface = parts.Collapsible;

/** The `trigger` part. */
export const CollapsibleTrigger = parts.Trigger;

/** The `panel` part. */
export const CollapsiblePanel = parts.Panel;
