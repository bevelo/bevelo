/**
 * @stable
 */
import { label } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Label = createReactComponent(label);

/** Props for `Label`. */
export type LabelProps = PropsOfComponent<typeof Label>;
