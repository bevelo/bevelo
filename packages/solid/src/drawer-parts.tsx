// The composition surface for `Drawer` on Solid: a root that publishes the
// primitive and one component per part. A host that wants the kit's whole
// element uses `Drawer` from its wrapper; this file is for the host that places
// the pieces itself.
//
// The parts are the same slots the wrapper renders, with the same tags and
// attributes: they come from the primitive's own slot definitions, so this file
// never hard-codes markup the component owns. The root part portals into the
// layer root, as the wrapper's panel does; `Handle`/`Close` are the drawer's own
// controls.
//
// What this surface does not reproduce is content the view-based component
// rendered for a part — the close button's ×, and the title's text. The kernel
// has no content slot, so a composed `DrawerClosePart` renders the
// host's children only; the wrapper keeps the ×.
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and `drawer` is
// still in its TARGETS. Plan W4-41 moves emission onto the primitive; until
// then the generator refuses to overwrite this file because it carries no
// `@generated` marker.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { JSX } from "solid-js";
import { drawerPrimitive } from "@bevelo/core/primitives/drawer";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type DrawerRootPartProps = HeadlessRootPropsOf<typeof drawerPrimitive> & {
  readonly children?: JSX.Element;
};

const parts = createParts(drawerPrimitive, {
  root: { portal: true },
  handle: "button",
  close: "button",
});

/** The composition root: it creates the instance and renders the root part. */
export const DrawerRootPart = parts.Root;

export const { Handle: DrawerHandlePart, Close: DrawerClosePart } = parts;

/** The `handle` part. */
/** The `close` part. */
