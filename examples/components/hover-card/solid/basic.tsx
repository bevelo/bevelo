// The Solid port of components/hover-card/react/basic.tsx (hover-card-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { HoverCard } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const preview: Child[] = [
  { tag: "strong", children: ["Ada Lovelace"] },
  { tag: "p", children: ["Mathematician"] },
  { tag: "p", children: ["Wrote the first published algorithm intended for a machine."] },
];

/** Controlled: the trigger's pointer events own open, the card reports the rest. */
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
          Ada Lovelace
        </button>
      </div>
      <HoverCard
        open={open()}
        anchor={() => trigger}
        label="Ada Lovelace"
        children={preview}
        onOpenChange={(next) => setOpen(next)}
      />
    </div>
  );
}
