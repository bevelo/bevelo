// The composition surface for `Sheet`: a root that publishes the primitive and
// one component per part. A host that wants the kit's whole element uses `Sheet`
// from its wrapper; this file is for the host that places the pieces itself.
//
// The parts are the same slots the wrapper renders, with the same tags and
// attributes: they come from the primitive's own slot definitions, so this file
// never hard-codes markup the component owns. The root portals into the layer
// root, as the wrapper's panel does; `Body` is the scroll region, and
// `Handle`/`Close` are the sheet's own controls.
//
// What this surface does not render is component-owned content — the close
// button's ×. The kernel has no content slot, so a composed `SheetClosePart`
// renders the host's children only; the wrapper renders the ×.
//
// Hand-written: it carries no `@generated` marker, so scripts/generate-parts.mjs
// leaves it alone.
//
// @experimental — may change in any minor release.

import type { ReactNode } from "react";
import { sheetPrimitive } from "@bevelo/core/primitives/sheet";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type SheetRootPartProps = HeadlessRootPropsOf<typeof sheetPrimitive> & {
  readonly children?: ReactNode;
};

const parts = /* @__PURE__ */ createParts(sheetPrimitive, {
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
