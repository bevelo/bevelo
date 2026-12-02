// The Solid port of components/toolbar/react/vertical.tsx (toolbar-vertical): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Toolbar } from "@bevelo/solid";
import type { ToolbarItem } from "@bevelo/core";

const items: readonly ToolbarItem[] = [
  { value: "undo", label: "Undo" },
  { value: "redo", label: "Redo", disabled: true },
];

/** orientation swaps the arrow pair to Up and Down; the look stays the host's. */
export function Example() {
  const [log, setLog] = createSignal("nothing activated");
  return (
    <div class="stack">
      <Toolbar
        label="History"
        orientation="vertical"
        items={items}
        onClick={setLog}
      />
      <p class="muted" data-log>last action: {log()}</p>
    </div>
  );
}
