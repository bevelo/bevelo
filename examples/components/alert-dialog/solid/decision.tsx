// The Solid port of components/alert-dialog/react/decision.tsx (alert-dialog-decision): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { AlertDialog } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const body: Child[] = ["This cannot be undone."];

/** Controlled: the host owns open and writes every report back. */
export function Example() {
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("nothing answered yet");
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setOpen(true)}>Delete project</button>
      </div>
      <AlertDialog
        open={open()}
        label="Delete project"
        description="The project, its history and its open tasks are removed for everyone."
        confirmLabel="Delete"
        cancelLabel="Keep"
        children={body}
        onOpenChange={(next, reason) => {
          setOpen(next);
          setLog("onOpenChange(" + next + ", " + reason + ")");
        }}
        onConfirm={() => setLog("confirmed: the project was deleted")}
        onCancel={() => setLog("cancelled: nothing changed")}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
