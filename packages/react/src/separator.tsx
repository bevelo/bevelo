/**
 * @stable
 */
import { separator } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Separator = createReactComponent(separator);

/** Props for `Separator`. */
export type SeparatorProps = PropsOfComponent<typeof Separator>;
