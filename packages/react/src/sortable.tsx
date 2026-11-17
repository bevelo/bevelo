/**
 * @stable
 */
import { sortable } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Sortable = createReactComponent(sortable);

/** Props for `Sortable`. */
export type SortableProps = PropsOfComponent<typeof Sortable>;

export { SortableRoot, SortableInstructions } from "./sortable-parts";
export type { SortableRootProps } from "./sortable-parts";
