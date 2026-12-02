// The composition surface for `Sidebar` on Solid: `SidebarRootPart` creates the
// instance and provides it; each part borrows the instance's attributes onto the
// host's element through `createParts`.
//
// `SidebarSurfacePart` is the shell's own `<aside>` element — the same element the
// composition root renders, named as a part because the view-based component
// marked it `data-part="sidebar"`. `SidebarNavPart` is the labelled landmark.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { sidebarPrimitive } from "@bevelo/core/primitives/sidebar";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type SidebarRootPartProps = HeadlessRootPropsOf<typeof sidebarPrimitive>;

const parts = createParts(sidebarPrimitive, {
  sidebar: {},
  nav: {},
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const SidebarRootPart = parts.Root;

/** The `sidebar` part: the shell's own surface element. */
export const SidebarSurfacePart = parts.Sidebar;

/** The `nav` part: the labelled navigation landmark. */
export const SidebarNavPart = parts.Nav;
