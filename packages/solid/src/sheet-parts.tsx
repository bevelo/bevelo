// The composition surface for `Sheet` on Solid: a root that publishes the
// primitive and one component per part. A host that wants the kit's whole
// element uses `Sheet` from its wrapper; this file is for the host that places
// the pieces itself.
//
// The parts are the same slots the wrapper renders, with the same tags and
// attributes: they come from the primitive's own slot definitions, so this file
// never hard-codes markup the component owns. The root portals into the layer
// root, as the wrapper's panel does; `Body` is the scroll region, and
// `Handle`/`Close` are the sheet's own controls.
//
// What this surface does not reproduce is content the view-based component
// rendered for a part — the close button's ×. The kernel has no content slot
//, so a composed `SheetClosePart` renders the host's children only; the
// wrapper keeps the ×.
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and `sheet` is
// still in its TARGETS. Plan W4-41 moves emission onto the primitive; until
// then the generator refuses to overwrite this file because it carries no
// `@generated` marker.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { JSX } from "solid-js";
import { sheetPrimitive } from "@bevelo/core/primitives/sheet";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type SheetRootPartProps = HeadlessRootPropsOf<typeof sheetPrimitive> & {
  readonly children?: JSX.Element;
};

const parts = createParts(sheetPrimitive, {
  root: { portal: true },
  body: "div",
  handle: "button",
  close: "button",
});

/** The composition root: it creates the instance and renders the root part. */
export const SheetRootPart = parts.Root;

export const { Body: SheetBodyPart, Handle: SheetHandlePart, Close: SheetClosePart } = parts;

/** The `body` part. */
/** The `handle` part. */
/** The `close` part. */
