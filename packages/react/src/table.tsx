/**
 * @stable
 */
import { table } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

// Cells are description children (`Child[]`) rather than React nodes: a cell is
// data handed to the component, not a subtree it renders. Wrap a cell that needs
// JSX with toChildren() from ./children, or use the children prop style used by
// the other components.

export const Table = createReactComponent(table);

/** Props for `Table`. */
export type TableProps = PropsOfComponent<typeof Table>;
export { TableRoot, TableCaption, TableHead, TableBody } from "./table-parts";
export type { TableRootProps } from "./table-parts";
