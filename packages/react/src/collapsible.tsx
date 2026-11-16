/**
 * @stable
 */
import { collapsible } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Collapsible = createReactComponent(collapsible);

/** Props for `Collapsible`. */
export type CollapsibleProps = PropsOfComponent<typeof Collapsible>;
