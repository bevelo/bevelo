// The Solid port of components/hover-card/react/focus.tsx (hover-card-focus): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { HoverCard } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const preview: Child[] = [
  { tag: "strong", children: ["Preview by focus"] },
  { tag: "p", children: ["No focus is moved"] },
  { tag: "p", children: ["Tab away and the card goes with it."] },
];

/** Focus shows the card too; Escape still closes it and focus never moves in. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("not shown yet");
  return (
    <div class="stack">
      <div class="row">
        <button
          ref={trigger}
          type="button"
          onPointerEnter={() => setOpen(true)}
          onPointerLeave={() => setOpen(false)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        >
          Keyboard-reachable trigger
        </button>
      </div>
      <HoverCard
        open={open()}
        onOpenChange={(next) => {
          setOpen(next);
          setLog(next ? "opened" : "closed");
        }}
        anchor={() => trigger}
        openDelay={0}
        closeDelay={0}
        label="Preview"
        children={preview}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
