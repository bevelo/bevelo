// The Solid port of components/checkbox/react/button-shape.tsx (checkbox-button-shape): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Checkbox } from "@bevelo/solid";

/** renderAsButton: role=checkbox on a real button; Enter never activates. */
export function Example() {
  const [pinned, setPinned] = createSignal(false);
  return (
    <div class="stack">
      <Checkbox renderAsButton label="Pin to top" checked={pinned()} onChange={setPinned} />
      <Checkbox renderAsButton label="Unavailable pin" disabled />
      <p class="muted" data-log>pinned: {String(pinned())}</p>
    </div>
  );
}
