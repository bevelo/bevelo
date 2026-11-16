/**
 * @stable
 */
import { treeGrid } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const TreeGrid = createReactComponent(treeGrid);

/** Props for `TreeGrid`. */
export type TreeGridProps = PropsOfComponent<typeof TreeGrid>;
