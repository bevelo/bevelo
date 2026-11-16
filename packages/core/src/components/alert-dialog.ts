// An alert dialog: the same panel as dialog, but a decision the user must
// answer. It is a thin configuration of dialog.ts — the family's layer, focus
// and dismissal logic is imported, not copied.
//
// Two defaults differ, and both are deliberate:
//
// - `dismissible` is false. Escape and outside presses are deferred (the shared
//   setup returns false to the platform), so the panel does not disappear by an
//   accidental gesture. The two buttons below the content are the way out.
// - `initialFocus` is "first": an alert dialog opens onto its first control
//   (Cancel, because it is rendered first), so the keyboard user answers it
//   instead of hunting for the panel.
//
// The buttons are part of the component rather than host children because the
// contract — both buttons close, Cancel and Escape report through onCancel,
// Confirm reports through onConfirm — is what makes the pattern testable. A
// host that needs different wording passes `confirmLabel`/`cancelLabel`; it
// does not rebuild the footer.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import type { Child } from "../render";
import { dialogProps, setupDialog } from "./dialog";

const alertDialogProps = {
  ...dialogProps,
  /** Refuses Escape and outside presses; the buttons are the way out. */
  dismissible: prop.boolean(false),
  /** An alert dialog opens onto its first control. */
  initialFocus: prop.choice(["first", "panel", "none"] as const, "first"),
  label: prop.text("Alert"),
  confirmLabel: prop.text("Confirm"),
  cancelLabel: prop.text("Cancel"),
  /** Reports the affirmative answer. */
  onConfirm: prop.fn<() => void>(),
  /** Reports the negative answer, including a dismissal when dismissible. */
  onCancel: prop.fn<() => void>(),
};

export const alertDialog = defineComponent({
  name: "alert-dialog",
  props: alertDialogProps,
  setup(context) {
    return setupDialog(context, {
      role: "alertdialog",
      family: "alert-dialog",
      // A decision is named by a title, and this configuration is the panel: no
      // other layer renders one for it.
      titled: true,
      // Parts: the title and the description are the family's; this
      // configuration adds the row and its two answers (actions, cancel,
      // confirm). There is no separate close part: Cancel closes and is the
      // negative answer, so it is already named for what it is, and the panel -
      // the root - keeps no marker.
      actions(current, controls): readonly Child[] {
        return [
          {
            tag: "div",
            attrs: { "data-part": "actions" },
            children: [
              {
                tag: "button",
                attrs: {
                  type: "button",
                  "data-part": "cancel",
                  // The family's visible way out is the reference's close part:
                  // a ported stylesheet paints [data-slot="alert-dialog-close"].
                  "data-slot": "alert-dialog-close",
                  "data-action": "cancel",
                },
                on: {
                  click: () => {
                    // Cancel is an explicit answer, so it closes even though the
                    // dialog is not dismissible.
                    current.onCancel?.();
                    controls.close("close-press");
                  },
                },
                children: [current.cancelLabel],
              },
              {
                tag: "button",
                attrs: {
                  type: "button",
                  "data-part": "confirm",
                  "data-action": "confirm",
                },
                on: {
                  click: () => {
                    current.onConfirm?.();
                    controls.close("imperative");
                  },
                },
                children: [current.confirmLabel],
              },
            ],
          },
        ];
      },
      onDismissReason(reason, current) {
        // A dismissal is a cancellation. "close-press" is the Cancel button,
        // which already reported; reporting again would double-call the host.
        if (reason !== "close-press") {
          current.onCancel?.();
        }
      },
    });
  },
});
