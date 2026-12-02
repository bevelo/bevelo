// A disabled popover in @bevelo/solid: the trigger asks to open and the panel
// refuses, while the trigger's own handler still runs.
import { createSignal } from "solid-js";
import { Popover } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const body: Child[] = [
  { tag: "p", children: ["This text is never shown while the panel is disabled."] },
];

/** disabled vetoes the open; the trigger's own handler still runs. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("no request yet");
  return (
    <div class="stack">
      <div class="row">
        <button
          ref={trigger}
          type="button"
          onClick={() => {
            setOpen(true);
            setLog("the trigger asked to open");
          }}
        >
          Open a disabled panel
        </button>
      </div>
      <Popover
        open={open()}
        disabled
        label="Unavailable"
        anchor={() => trigger}
        children={body}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
