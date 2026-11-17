/**
 * A sheet, wrapped for React: a panel from an edge that rests on the places it
 * was given, follows a finger, and hands a pull to its scroll body before
 * taking it.
 *
 * `children` is React content: the definition is @ui-kit/core's sheet, and the
 * adapter portals the host's nodes into the content slot inside the sheet's
 * body scroll region, so a kit component can live there and still be the
 * element the scroll hand-off reads. ./sheet-component re-exports the core
 * definition; this module only names it for React.
 *
 * @experimental - the core foundation behind it is new; the shape may change in
 * any minor release.
 */
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";
import { sheet } from "./sheet-component";

export const Sheet = createReactComponent(sheet, { channels: true });

/** Props for `Sheet`. */
export type SheetProps = PropsOfComponent<typeof Sheet>;

// The reason a sheet closed, widened with the gesture that is its own.
export type { SheetDismissReason } from "./sheet-component";

export { SheetRoot, SheetBody, SheetHandle, SheetClose } from "./sheet-parts";
export type { SheetRootProps } from "./sheet-parts";
