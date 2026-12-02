/**
 * @stable
 */
import type { JSX } from "solid-js";
import type { Child } from "@bevelo/core";
import { DialogSurface } from "./dialog-view";
import { hostProps } from "./headless-props";
import type { DialogProps } from "./dialog";

// An alert dialog: the same panel as dialog, but a decision the user must
// answer. It is a thin configuration of the shared surface — the family's open
// graph, layer, focus and dismissal policy come from `primitives/dialog.ts`.
//
// Two defaults differ, and both are deliberate: it is not dismissible (Escape
// and outside presses are deferred), and it opens onto its first control
// (Cancel, rendered first), so a keyboard user answers it instead of hunting for
// the panel.

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = [
  "open",
  "defaultOpen",
  "modal",
  "dismissible",
  "initialFocus",
  "label",
  "id",
  "description",
  "onOpenChange",
  "confirmLabel",
  "cancelLabel",
  "onConfirm",
  "onCancel",
  "ref",
] as const;

export interface AlertDialogProps extends Omit<DialogProps, "label" | "children" | "controller"> {
  /** The panel's content, or a description list. */
  children?: JSX.Element | readonly Child[] | undefined;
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
}

/**
 * An alert dialog: a decision that must be answered before the page is usable.
 */
export function AlertDialog(props: AlertDialogProps): JSX.Element {
  return (
    <DialogSurface
      alert
      options={() => ({
        open: props.open,
        defaultOpen: props.defaultOpen,
        modal: props.modal ?? true,
        dismissible: props.dismissible ?? false,
        initialFocus: props.initialFocus ?? "first",
        label: props.label ?? "Alert",
        id: props.id ?? "",
        description: props.description ?? "",
        onOpenChange: props.onOpenChange,
        onDismissAttempt: props.onDismissAttempt,
        confirmLabel: props.confirmLabel ?? "Confirm",
        cancelLabel: props.cancelLabel ?? "Cancel",
        onConfirm: props.onConfirm,
        onCancel: props.onCancel,
      })}
      children={() => props.children}
      host={() => hostProps(props as unknown as Record<string, unknown>, OWNED)}
      render={props.render}
      ref={props.ref}
    />
  );
}

Object.defineProperty(AlertDialog, "name", { value: "alert-dialog", configurable: true });

export {
  AlertDialogRootPart,
  AlertDialogActionsPart,
  AlertDialogCancelPart,
  AlertDialogConfirmPart,
} from "./alert-dialog-parts";
export type { AlertDialogRootPartProps } from "./alert-dialog-parts";
