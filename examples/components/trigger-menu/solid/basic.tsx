// The Solid port of components/trigger-menu/react/basic.tsx (trigger-menu-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { TriggerMenu } from "@bevelo/solid";
import type { MenuItem } from "@bevelo/core";

const items: readonly MenuItem[] = [
  { id: "new", label: "New file", shortcut: "mod+N" },
  { id: "open", label: "Open...", shortcut: "mod+O" },
  { id: "save", label: "Save", shortcut: "mod+S" },
  { id: "separator-1", label: "", kind: "separator" },
  { id: "delete", label: "Delete", disabled: true },
];

/** Uncontrolled: the trigger owns the panel, the chosen id is reported. */
export function Example() {
  const [chosen, setChosen] = createSignal("nothing chosen");
  return (
    <div class="stack">
      <TriggerMenu triggerLabel="File actions" items={items} onSelect={setChosen} />
      <p class="muted" data-log>chosen: {chosen()}</p>
    </div>
  );
}
