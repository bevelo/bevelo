/**
 * A sheet, wrapped for React: a panel from an edge that rests on the places it
 * was given, follows a finger, and hands a pull to its scroll body before
 * taking it.
 *
 * `children` is React content: the core definition is the dialog family's, so
 * the host's nodes are portalled into the sheet's body slot and a kit
 * component can live there. The definition itself is in ./sheet-component, and
 * it is core's dialog family plus the popups foundation's sheet maths - this
 * module only places it.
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
