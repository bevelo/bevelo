/**
 * @stable
 */
import { alertDialog } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const AlertDialog = createReactComponent(alertDialog);

/** Props for `AlertDialog`. */
export type AlertDialogProps = PropsOfComponent<typeof AlertDialog>;

export { AlertDialogRoot, AlertDialogActions, AlertDialogCancel, AlertDialogConfirm } from "./alert-dialog-parts";
export type { AlertDialogRootProps } from "./alert-dialog-parts";
