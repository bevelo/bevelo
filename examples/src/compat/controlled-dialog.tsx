// The open/onOpenChange pair, including Escape.
//
// A controlled dialog reports every close it would perform - the trigger's
// request, the close button, Escape - with the reason. The host holds the one
// boolean, so aria-expanded, the panel and the focus trap cannot drift.

import { useState } from "react";
import { Button, Dialog, DialogContent, DialogTitle, DialogTrigger } from "@bevelo/react";

/** A dialog the host opens and closes, logging the reason. */
export function ConfirmDialog() {
  const [open, setOpen] = useState(false);
  const [log, setLog] = useState("no request yet");
  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next, reason) => {
          setLog("asked to " + (next ? "open" : "close") + " because " + reason);
          setOpen(next);
        }}
      >
        <DialogTrigger>
          <Button onClick={() => setLog("trigger pressed")}>Delete project</Button>
        </DialogTrigger>
        <DialogContent label="Delete project">
          <DialogTitle>Delete project?</DialogTitle>
          <p>This cannot be undone. Press Escape to keep the project.</p>
        </DialogContent>
      </Dialog>
      <p data-log>{log}</p>
    </>
  );
}

export const controlledDialogExample = {
  id: "compat-controlled-dialog",
  title: "open + onOpenChange, Escape included",
  description:
    "The host owns the open value; the dialog reports the trigger, Escape and the close button through one callback, with the reason, so a host can treat them differently.",
  render: () => <ConfirmDialog />,
} as const;
