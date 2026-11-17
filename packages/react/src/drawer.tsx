/**
 * A drawer: a panel anchored to an edge of the viewport.
 *
 * `Drawer` is @ui-kit/core's drawer - the dialog family with a side, a fixed
 * size and a drag toward its own edge - and it is @stable. `SheetDrawer` is the
 * sheet family's reading of the same surface: the same component as <Sheet>,
 * with the edge narrowed to a side and the places narrowed to the one detent it
 * is given. Both live here because a host picks one by what it needs: a fixed
 * size and a swipe, or detents, a rubber band and the scroll hand-off.
 *
 * @experimental - SheetDrawer's core foundation is new; Drawer is stable and
 * unchanged.
 */
import { createElement } from "react";
import type { ReactElement } from "react";
import { drawer } from "@ui-kit/core";
import type { SheetDetent } from "@ui-kit/core/foundation/popups";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";
import { Sheet } from "./sheet";
import type { SheetProps } from "./sheet";

export const Drawer = createReactComponent(drawer, { channels: true });

/** Props for `Drawer`. */
export type DrawerProps = PropsOfComponent<typeof Drawer>;

/**
 * The props a sheet drawer takes: the sheet's own, with the edge narrowed to a
 * side and the list of places replaced by the one place a drawer rests on.
 */
export type SheetDrawerProps = Omit<SheetProps, "side" | "detents"> & {
  /** The edge it comes from. A drawer has no top/bottom reading. */
  side?: "left" | "right" | undefined;
  /** The one place it rests on. `"content"` is its own measured size. */
  detent?: SheetDetent | undefined;
};

/**
 * A sheet configured as a drawer: one side, one place.
 *
 * It is `<Sheet>` - the same definition, the same layer, focus trap, drag and
 * hand-off - and the two lines below are the whole difference. That is the
 * point: a side panel is a sheet whose edge is fixed and whose list of places
 * has one entry, so there is nothing to re-implement and nothing to keep in
 * sync.
 */
export function SheetDrawer(props: SheetDrawerProps): ReactElement {
  const { side = "right", detent = "content", ...rest } = props;
  return createElement(Sheet, { ...rest, side, detents: [detent] });
}

SheetDrawer.displayName = "SheetDrawer";

// What a sheet reports when it closes, widened with the gesture it adds.
export type { SheetDismissReason } from "./sheet-component";

export { DrawerRoot, DrawerHandle, DrawerClose } from "./drawer-parts";
export type { DrawerRootProps } from "./drawer-parts";
