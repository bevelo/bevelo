/**
 * @stable
 */
import { treeGrid } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const TreeGrid = createReactComponent(treeGrid);

/** Props for `TreeGrid`. */
export type TreeGridProps = PropsOfComponent<typeof TreeGrid>;
export { TreeGridRoot, TreeGridCaption, TreeGridHead, TreeGridBody } from "./tree-grid-parts";
export type { TreeGridRootProps } from "./tree-grid-parts";
