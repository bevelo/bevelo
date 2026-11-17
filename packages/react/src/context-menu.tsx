// A context menu: the menu, opened at a point the host names.
//
// The point is data (`x`, `y`): the gestures that produce one belong to menu's
// context trigger, and this component serves the cases no DOM area owns - a
// canvas, a row handler, a keyboard command, a shell's native menu callback.
// The panel is portalled to the layer root by the popups foundation, so it takes
// no React children: the rows are `items`.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { contextMenu } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const ContextMenu = createReactComponent(contextMenu, { channels: true });

/** Props for `ContextMenu`. */
export type ContextMenuProps = PropsOfComponent<typeof ContextMenu>;

export { ContextMenuRoot, ContextMenuAnchor } from "./context-menu-parts";
export type { ContextMenuRootProps } from "./context-menu-parts";
