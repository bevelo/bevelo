// The composition surface for `Accordion` on the headless primitive.
//
// `AccordionRootPart` creates the instance and publishes it; every part reads it from
// context and borrows the component's own attributes and listeners onto the
// host's elements. The host places the sections, so the item/trigger/panel
// elements and their content are the host's; the primitive still owns the open
// set, the tab stop and the ids.
//
// Hand-written: it carries no `@generated` marker, so scripts/generate-parts.mjs
// leaves it alone.
//
// The primitive also has a `header` part (the `<hN>` around a trigger, with the
// clamped `headingLevel`). This surface does not publish it: the whole
// `Accordion` renders the heading, and a composed host wraps
// `AccordionTriggerPart` in its own heading.
//
// @experimental — may change in any minor release.

import { createElement, type ReactNode } from "react";
import { accordionPrimitive } from "@bevelo/core";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

const parts = /* @__PURE__ */ createParts(accordionPrimitive, {
  root: "div",
  // The component's own name for the root element: the exported
  // `AccordionSurfacePart` is the same element as `AccordionRootPart` renders.
  accordion: "div",
  item: "div",
  trigger: "button",
  panel: "div",
});

/** Props for the composition root: the whole component's props, plus children. */
export type AccordionRootPartProps = HeadlessRootPropsOf<typeof accordionPrimitive>;

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export function AccordionRootPart(props: AccordionRootPartProps): ReactNode {
  return createElement(parts.Root, props);
}

AccordionRootPart.displayName = "AccordionRootPart";

/** The `accordion` part: the root element under the component's own name. */
export const AccordionSurfacePart = parts.Accordion;

/** The `item` part. */
export const AccordionItemPart = parts.Item;

/** The `trigger` part. */
export const AccordionTriggerPart = parts.Trigger;

/** The `panel` part. */
export const AccordionPanelPart = parts.Panel;
