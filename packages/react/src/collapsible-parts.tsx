// The composition surface for `Collapsible` on the headless primitive.
//
// `CollapsibleRootPart` creates the instance and publishes it; `CollapsibleSurfacePart`,
// `CollapsibleTriggerPart` and `CollapsiblePanelPart` read it from context and borrow the
// component's own attributes and listeners onto the host's elements. A host that
// places the parts itself owns the tags and the content; the primitive still owns
// the open model and the id pair.
//
// Hand-written: it carries no `@generated` marker, so scripts/generate-parts.mjs
// leaves it alone.
//
// @experimental — may change in any minor release.

import { createElement, type ReactNode } from "react";
import { collapsiblePrimitive } from "@bevelo/core";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

const parts = /* @__PURE__ */ createParts(collapsiblePrimitive, {
  root: "div",
  // The component's own name for the root element: the exported
  // `CollapsibleSurfacePart` is the same element as `CollapsibleRootPart` renders.
  collapsible: "div",
  trigger: "button",
  panel: "div",
});

/** Props for the composition root: the whole component's props, plus children. */
export type CollapsibleRootPartProps = HeadlessRootPropsOf<typeof collapsiblePrimitive>;

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export function CollapsibleRootPart(props: CollapsibleRootPartProps): ReactNode {
  return createElement(parts.Root, props);
}

CollapsibleRootPart.displayName = "CollapsibleRootPart";

/** The `collapsible` part: the root element under the component's own name. */
export const CollapsibleSurfacePart = parts.Collapsible;

/** The `trigger` part. */
export const CollapsibleTriggerPart = parts.Trigger;

/** The `panel` part. */
export const CollapsiblePanelPart = parts.Panel;
