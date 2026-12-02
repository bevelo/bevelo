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
// The kernel has no content slot, so a part renders no content of its own: a
// composed `DrawerClosePart` renders the host's children only, and the title's
// text is the host's too. The wrapper renders the close button's ×.
//
// Hand-written: it carries no `@generated` marker, so scripts/generate-parts.mjs
// leaves it alone.
//
// @experimental — may change in any minor release.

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
