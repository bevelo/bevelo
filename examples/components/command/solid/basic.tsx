// The Solid port of components/command/react/basic.tsx (command-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Command } from "@bevelo/solid";
import type { CommandGroup } from "@bevelo/core";

const groups: readonly CommandGroup[] = [
  {
    id: "file",
    label: "File",
    items: [
      { id: "new-file", label: "New file", shortcut: "mod+n" },
      { id: "save", label: "Save", shortcut: "mod+s" },
    ],
  },
  {
    id: "edit",
    label: "Edit",
    items: [
      { id: "rename", label: "Rename", keywords: ["title", "name"] },
      { id: "delete", label: "Delete permanently", disabled: true },
    ],
  },
];

/** Controlled: the host opens the palette and writes the close request back. */
export function Example() {
  const [open, setOpen] = createSignal(false);
  const [last, setLast] = createSignal("nothing run yet");
  return (
    <div class="stack">
      <button type="button" onClick={() => setOpen(true)}>Open command palette</button>
      <p class="muted" data-log>last run: {last()}</p>
      <Command
        open={open()}
        groups={groups}
        onOpenChange={(next) => setOpen(next)}
        onRun={(id) => setLast(id)}
      />
    </div>
  );
}
