// The Solid port of components/menu/react/basic.tsx (menu-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Menu } from "@bevelo/solid";
import type { MenuItem } from "@bevelo/core";

const items: MenuItem[] = [
  { id: "rename", label: "Rename", shortcut: "F2" },
  { id: "duplicate", label: "Duplicate", shortcut: "Ctrl+D" },
  { id: "delete", label: "Delete", disabled: true },
];

/** The host owns the trigger and the open value, as the schema menu expects. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("nothing chosen yet");
  return (
    <div class="stack">
      <div class="row">
        <button ref={trigger} type="button" onClick={() => setOpen((current) => !current)}>
          Actions
        </button>
      </div>
      <Menu
        open={open()}
        label="Actions"
        anchor={() => trigger}
        items={items}
        onOpenChange={(next) => setOpen(next)}
        onSelect={(id) => setLog("chose " + id)}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
