import { useState } from "react";
import { AlertDialog } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "alert-dialog",
  title: "Alert Dialog",
  description:
    "A modal panel that asks for a decision and cannot be waved away by accident. It is the dialog family with two changed defaults: Escape and outside presses are deferred, and the first control, Cancel, receives focus.",
  spec: "APG: Alert Dialog",
  keyboard: [
    {
      keys: "Tab",
      does: "Moves through the panel's controls; the layer traps focus and wraps from the last control to the first.",
    },
    {
      keys: "Shift+Tab",
      does: "Moves backwards through the controls and wraps from the first to the last.",
    },
    {
      keys: "Escape",
      does: "Deferred by default, so it does nothing; when dismissible is true it counts as a cancellation and reports onCancel.",
    },
    {
      keys: "Enter",
      does: "Activates the focused button, Cancel or Confirm.",
    },
    {
      keys: "Space",
      does: "Activates the focused button.",
    },
  ],
  notes: [
    "dismissible defaults to false, so Escape and outside presses are left to the page. The two footer buttons are the only way out until a host opts into dismissal.",
    "The footer belongs to the component: Cancel renders before Confirm and receives initial focus. confirmLabel and cancelLabel change the words, not the structure.",
    "onOpenChange reports every open and close request with a reason (close-press for Cancel, imperative for Confirm or the api), while onConfirm and onCancel report the answer itself.",
    "The panel and its backdrop are portalled into the shared layer root and the page is made inert while it is open. The component renders no trigger; the host opens it with open or the instance api.",
    "open makes the dialog controlled. Without onOpenChange, a controlled dialog can never close.",
    "description is rendered inside the panel and wired through aria-describedby; the backdrop has no styling of its own, so a host stylesheet decides how much the page dims.",
  ],
  examples: [
    {
      id: "alert-dialog-decision",
      title: "A decision with custom words",
      description:
        "The host owns open and logs both answers. Cancel and Confirm close the panel and report separately, and the host copies the next open state from onOpenChange.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("nothing answered yet");
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setOpen(true)}>
                Delete project
              </button>
            </div>
            <AlertDialog
              open={open}
              onOpenChange={(next) => setOpen(next)}
              label="Delete project"
              description="The project, its history and its open tasks are removed for everyone."
              confirmLabel="Delete"
              cancelLabel="Keep"
              onConfirm={() => setLog("confirmed: the project was deleted")}
              onCancel={() => setLog("cancelled: nothing changed")}
            >
              {["This cannot be undone."]}
            </AlertDialog>
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "alert-dialog-deferred-escape",
      title: "Escape is deferred",
      description:
        "With the default dismissible false, Escape and a press outside the panel are ignored: the decision waits for Cancel. Cancel still closes and reports onCancel.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("nothing answered yet");
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setOpen(true)}>
                Discard draft
              </button>
            </div>
            <AlertDialog
              open={open}
              onOpenChange={(next) => setOpen(next)}
              label="Discard draft"
              description="Press Escape or click outside and nothing happens. Only the two buttons answer the question."
              confirmLabel="Discard"
              cancelLabel="Keep editing"
              onConfirm={() => setLog("confirmed: draft discarded")}
              onCancel={() => setLog("cancelled: draft kept")}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "alert-dialog-dismissible",
      title: "Dismissible",
      description:
        "dismissible turns Escape and the backdrop into a cancellation. The reason arrives in onOpenChange, so the host can tell a backdrop press from a button.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("nothing answered yet");
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setOpen(true)}>
                End session
              </button>
            </div>
            <AlertDialog
              open={open}
              dismissible
              onOpenChange={(next, reason) => {
                setOpen(next);
                if (!next) {
                  setLog("closed with reason " + reason);
                }
              }}
              label="End session"
              description="This dialog can be cancelled with Escape or a press on the backdrop."
              confirmLabel="End session"
              cancelLabel="Stay signed in"
              onConfirm={() => setLog("confirmed: session ended")}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
  ],
};
