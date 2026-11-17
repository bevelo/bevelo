/**
 * @stable
 */
import { dialog } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `children` is React content: it is portalled into the panel's content slot, so a
 * kit component (a `<Button>`, a field, a nested dialog trigger) can live in the
 * panel and stay a React component. Description children (text, DOM elements or a
 * Child[] tree) still take the description channel and render after the slot.
 */
export const Dialog = createReactComponent(dialog);

/** Props for `Dialog`. */
export type DialogProps = PropsOfComponent<typeof Dialog>;
export { DialogRoot, DialogTitle, DialogDescription } from "./dialog-parts";
export type { DialogRootProps } from "./dialog-parts";
