/**
 * @stable
 */
import { toast } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Toast = createReactComponent(toast);

/** Props for `Toast`. */
export type ToastProps = PropsOfComponent<typeof Toast>;

export { ToastRoot, ToastTitle, ToastDescription, ToastClose } from "./toast-parts";
export type { ToastRootProps } from "./toast-parts";
