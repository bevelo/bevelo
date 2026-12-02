// The composition surface for `Accordion` on the headless primitive.
//
// `AccordionRootPart` creates the instance and publishes it; every part reads it from
// context and borrows the component's own attributes and listeners onto the
// host's elements. The host places the sections, so the item/trigger/panel
// elements and their content are the host's; the primitive still owns the open
// set, the tab stop and the ids.
//
// It replaces the generated file: the generator reads `data-part` from the
// view-based component and emits the old projection layer, and the headless
// surface is hand-written until the generator learns about it (plan W4-41).
//
// The primitive also has a `header` part (the `<hN>` around a trigger, with the
// clamped `headingLevel`). It is deliberately not published here: the kit's
// barrels are shared files this batch cannot edit, so a new export would be
// reachable from no import path — and publishing it only on the subpath would
// break `check-public-exports`, which requires the root entry to carry every
// name a subpath exports. The whole `Accordion` renders the heading; a composed
// host wraps `AccordionTriggerPart` in its own heading until the barrel gains the
// name (recorded in the batch's exportNeeds).
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { createElement, type ReactNode } from "react";
import { accordionPrimitive } from "@bevelo/core";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

const parts = createParts(accordionPrimitive, {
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
  return createElement(parts.Root as never, props);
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
