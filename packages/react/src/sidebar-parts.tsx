// The composition surface for `Sidebar`: a root that publishes the instance and
// one component per part the primitive describes.
//
// `SidebarSurface` is the shell's own `<aside>` element — the same element the
// composition root renders, named as a part because the view-based component
// marked it `data-part="sidebar"`. `SidebarNav` is the labelled landmark: place
// the links inside it, and the hidden/inert rule follows the instance's state.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { sidebarPrimitive } from "@ui-kit/core/primitives/sidebar";
import type { ReactNode } from "react";
import { createParts } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export interface SidebarRootProps {
  readonly [prop: string]: unknown;
  readonly children?: ReactNode;
}

const parts = createParts(sidebarPrimitive, {
  sidebar: {},
  nav: {},
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const SidebarRoot = Object.assign(parts.Root, { displayName: "SidebarRoot" });

/** The `sidebar` part: the shell's own surface element. */
export const SidebarSurface = parts.Sidebar;

/** The `nav` part: the labelled navigation landmark. */
export const SidebarNav = parts.Nav;
