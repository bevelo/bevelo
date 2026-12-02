// The Solid port of components/hover-card/react/placement.tsx (hover-card-placement): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { HoverCard } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const preview: Child[] = [
  { tag: "strong", children: ["Prefers top"] },
  { tag: "p", children: ['placement="top"'] },
  { tag: "p", children: ["It flips to the bottom when there is not enough room above."] },
];

/** placement is a preference; the engine flips when the side has no room. */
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
          Placed above
        </button>
      </div>
      <HoverCard
        open={open()}
        onOpenChange={setOpen}
        anchor={() => trigger}
        placement="top"
        label="Placed above"
        children={preview}
      />
    </div>
  );
}
