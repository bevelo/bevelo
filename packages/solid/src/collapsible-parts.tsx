// The composition surface for `Collapsible` on the headless primitive.
//
// `CollapsibleRootPart` creates the instance and publishes it; `CollapsibleSurfacePart`,
// `CollapsibleTriggerPart` and `CollapsiblePanelPart` read it from context and borrow the
// component's own attributes and listeners onto the host's elements.
//
// It replaces the generated file: the generator reads `data-part` from the
// view-based component and emits the old projection layer, and the headless
// surface is hand-written until the generator learns about it (plan W4-41).
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { JSX } from "solid-js";
import { collapsiblePrimitive } from "@bevelo/core";
import { createParts } from "./headless";

const parts = createParts(collapsiblePrimitive, {
  root: "div",
  // The component's own name for the root element: the exported
  // `CollapsibleSurfacePart` is the same element as `CollapsibleRootPart` renders.
  collapsible: "div",
  trigger: "button",
  panel: "div",
});

/** Props for the composition root: the whole component's props, plus children. */
export type CollapsibleRootPartProps = {
  children?: JSX.Element;
  readonly [key: string]: unknown;
};

/** The composition root: it creates the instance and renders the primitive's root. */
export const CollapsibleRootPart = parts.Root as unknown as (
  props: CollapsibleRootPartProps,
) => JSX.Element;

/** The `collapsible` part: the root element under the component's own name. */
export const CollapsibleSurfacePart = parts.Collapsible;

/** The `trigger` part. */
export const CollapsibleTriggerPart = parts.Trigger;

/** The `panel` part. */
export const CollapsiblePanelPart = parts.Panel;
