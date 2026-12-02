// The Solid port of components/toolbar/react/controller.tsx: a button and
// Alt+F10 in the notes move focus into the toolbar through its controller.
import { createSignal } from "solid-js";
import { Toolbar, createToolbarController } from "@bevelo/solid";
import type { ToolbarItem } from "@bevelo/core";

const items: ToolbarItem[] = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "link", label: "Insert link" },
];

export function Example() {
  const toolbar = createToolbarController();
  const [log, setLog] = createSignal("nothing activated");
  const shortcut = (event: KeyboardEvent): void => {
    if (event.altKey && event.key === "F10") {
      event.preventDefault();
      toolbar.focus();
    }
  };
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => toolbar.focus()}>
          Focus Toolbar
        </button>
      </div>
      <Toolbar controller={toolbar} label="Notes formatting" items={items} onClick={(value) => setLog(value)} />
      <textarea aria-label="Notes" placeholder="Type, then press Alt+F10" onKeyDown={shortcut} />
      <p class="muted" data-log>
        last action: {log()}
      </p>
    </div>
  );
}
