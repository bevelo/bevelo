// The Solid port of components/dialog/react/basic.tsx (dialog-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Dialog } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const body: Child[] = [
  { tag: "p", children: ["A dialog is a real modal: the page behind it is inert."] },
];

/** Controlled: the host owns open and writes every reported request back. */
export function Example() {
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("nothing has happened yet");
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setOpen(true)}>Open settings</button>
      </div>
      <Dialog
        open={open()}
        label="Settings"
        description="These changes apply to this document only."
        children={body}
        onOpenChange={(next, reason) => {
          setOpen(next);
          setLog("onOpenChange(" + next + ", " + reason + ")");
        }}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
