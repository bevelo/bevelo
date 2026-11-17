/**
 * @stable
 */
import { collapsible } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Collapsible = createReactComponent(collapsible);

/** Props for `Collapsible`. */
export type CollapsibleProps = PropsOfComponent<typeof Collapsible>;
export { CollapsibleRoot, CollapsibleSurface, CollapsibleTrigger, CollapsiblePanel } from "./collapsible-parts";
export type { CollapsibleRootProps } from "./collapsible-parts";
