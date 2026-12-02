// The Solid port of components/hover-card/react/controlled.tsx (hover-card-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { HoverCard } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const preview: Child[] = [
  { tag: "strong", children: ["Grace Hopper"] },
  { tag: "p", children: ["Rear admiral, compiler pioneer"] },
  { tag: "p", children: ["Popularised the term debugging after a moth in a relay."] },
];

/** Controlled: the pointer handlers ask, the host's open is the only truth. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="stack">
      <div class="row">
        <button
          ref={trigger}
          type="button"
          onPointerEnter={() => setOpen(true)}
          onPointerLeave={() => setOpen(false)}
        >
          Grace Hopper
        </button>
      </div>
      <HoverCard
        open={open()}
        onOpenChange={setOpen}
        anchor={() => trigger}
        label="Grace Hopper"
        children={preview}
      />
      <p class="muted" data-log>{open() ? "open (host owns the value)" : "closed (host owns the value)"}</p>
    </div>
  );
}
