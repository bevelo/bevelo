/**
 * @stable
 */
import type { ReactNode } from "react";
import { DialogSurface } from "./dialog-view";
import type { DialogProps } from "./dialog";

// An alert dialog: the same panel as dialog, but a decision the user must
// answer. It is a thin configuration of the shared surface — the family's open
// graph, layer, focus and dismissal policy come from `primitives/dialog.ts`.
//
// Two defaults differ, and both are deliberate:
//
// - `dismissible` is false. Escape and outside presses are deferred, so the panel
//   does not disappear by an accidental gesture. The two buttons are the way out.
// - `initialFocus` is "first": an alert dialog opens onto its first control
//   (Cancel, because it is rendered first), so the keyboard user answers it
//   instead of hunting for the panel.
//
// The buttons are part of the component rather than host children because the
// contract — both buttons close, Cancel and Escape report through onCancel,
// Confirm reports through onConfirm — is what makes the pattern testable.

export type AlertDialogProps = Omit<DialogProps, "label"> & {
  /** The panel's title and accessible name. */
  label?: string | undefined;
  /** The affirmative answer's text. */
  confirmLabel?: string | undefined;
  /** The negative answer's text. */
  cancelLabel?: string | undefined;
  /** Reports the affirmative answer. */
  onConfirm?: (() => void) | undefined;
  /** Reports the negative answer, including a dismissal when dismissible. */
  onCancel?: (() => void) | undefined;
};

/**
 * An alert dialog: a decision that must be answered before the page is usable.
 */
export function AlertDialog(props: AlertDialogProps): ReactNode {
  const {
    open,
    defaultOpen,
    modal = true,
    dismissible = false,
    initialFocus = "first",
    label = "Alert",
    id = "",
    description = "",
    onOpenChange,
    onDismissAttempt,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    onConfirm,
    onCancel,
    children,
    render,
    className,
    style,
    ref,
    ...element
  } = props;

  return (
    <DialogSurface
      alert
      options={{
        open,
        defaultOpen,
        modal,
        dismissible,
        initialFocus,
        label,
        id,
        description,
        onOpenChange,
        onDismissAttempt,
        confirmLabel,
        cancelLabel,
        onConfirm,
        onCancel,
      }}
      children={children}
      element={element}
      className={className}
      style={style}
      render={render}
      ref={ref}
    />
  );
}

AlertDialog.displayName = "alert-dialog";

export {
  AlertDialogRoot,
  AlertDialogActions,
  AlertDialogCancel,
  AlertDialogConfirm,
} from "./alert-dialog-parts";
export type { AlertDialogRootProps } from "./alert-dialog-parts";
