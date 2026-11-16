/**
 * @stable
 */
import { tree } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Tree = createReactComponent(tree);

/** Props for `Tree`. */
export type TreeProps = PropsOfComponent<typeof Tree>;
