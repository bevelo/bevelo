// The Solid port of components/popover/react/basic.tsx (popover-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Popover } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const body: Child[] = [
  { tag: "p", children: ["Dispatched on Tuesday. Two of the three parcels are on the van."] },
  { tag: "a", attrs: { href: "#popover-basic" }, children: ["Track it"] },
];

/** Controlled: the trigger and the panel report through one open value. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("nothing opened yet");
  return (
    <div class="stack">
      <div class="row">
        <button ref={trigger} type="button" onClick={() => setOpen(true)}>
          Show details
        </button>
      </div>
      <Popover
        open={open()}
        label="Delivery details"
        anchor={() => trigger}
        children={body}
        onOpenChange={(next) => {
          setOpen(next);
          setLog(next ? "open" : "closed by the user");
        }}
      />
      <p data-log>panel: {log()}</p>
    </div>
  );
}
