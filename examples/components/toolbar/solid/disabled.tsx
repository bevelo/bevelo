// The Solid port of components/toolbar/react/disabled.tsx (toolbar-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Toolbar } from "@bevelo/solid";
import type { ToolbarItem } from "@bevelo/core";

const items: readonly ToolbarItem[] = [
  { value: "cut", label: "Cut" },
  { value: "copy", label: "Copy" },
  { value: "paste", label: "Paste" },
  { value: "paste-special", label: "Paste special", disabled: true },
  { value: "clear", label: "Clear" },
];

/** disabled removes the roving engine: no tab stop, no arrows, no report. */
export function Example() {
  const [log, setLog] = createSignal("nothing activated");
  return (
    <div class="stack">
      <Toolbar label="Clipboard" items={items} disabled onClick={setLog} />
      <p class="muted" data-log>last action: {log()}</p>
    </div>
  );
}
