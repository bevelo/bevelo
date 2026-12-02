// The Solid port of components/toolbar/react/icons.tsx (toolbar-icons): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Toolbar } from "@bevelo/solid";
import type { ToolbarItem } from "@bevelo/core";

const items: readonly ToolbarItem[] = [
  {
    value: "undo",
    label: "Undo",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["↶"] }],
  },
  {
    value: "redo",
    label: "Redo",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["↷"] }],
  },
  {
    value: "zoom-in",
    label: "Zoom in",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["+"] }],
  },
  {
    value: "zoom-out",
    label: "Zoom out",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["-"] }],
  },
];

/** icon is description content; the label stays the accessible name. */
export function Example() {
  const [log, setLog] = createSignal("nothing activated");
  return (
    <div class="stack">
      <Toolbar label="Zoom and history" items={items} onClick={setLog} />
      <p class="muted" data-log>last action: {log()}</p>
    </div>
  );
}
