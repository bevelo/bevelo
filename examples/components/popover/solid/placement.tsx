// The Solid port of components/popover/react/placement.tsx (popover-placement): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Popover } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const body: Child[] = [
  { tag: "p", children: ["Asked for top with a 16px gap; near the top of the page it flips."] },
];

/** placement="top" + offset=16: a preference the engine may flip. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="stack">
      <div class="row">
        <button ref={trigger} type="button" onClick={() => setOpen(true)}>
          Open upwards
        </button>
      </div>
      <Popover
        open={open()}
        placement="top"
        offset={16}
        label="Above the trigger"
        anchor={() => trigger}
        children={body}
        onOpenChange={setOpen}
      />
    </div>
  );
}
