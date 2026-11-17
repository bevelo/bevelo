/**
 * @stable
 *
 * `element: "direct"` because a separator is placed between two inline areas and a container would add
 * a block-level node between them; the component has no interaction of its own.
 */
import { separator } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Separator = createReactComponent(separator, { element: "direct" });

/** Props for `Separator`. */
export type SeparatorProps = PropsOfComponent<typeof Separator>;
export { SeparatorRoot, SeparatorSurface } from "./separator-parts";
export type { SeparatorRootProps } from "./separator-parts";
