/**
 * @stable
 */
import { resizable } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Resizable = createReactComponent(resizable);

/** Props for `Resizable`. */
export type ResizableProps = PropsOfComponent<typeof Resizable>;
export { ResizableRoot, ResizablePanel, ResizableHandle, ResizableSurface } from "./resizable-parts";
export type { ResizableRootProps } from "./resizable-parts";
