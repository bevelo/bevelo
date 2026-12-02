// The Solid port of components/toggle-group/react/basic.tsx (toggle-group-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { ToggleGroup } from "@bevelo/solid";
import type { ToggleGroupItem } from "@bevelo/core";

const items: readonly ToggleGroupItem[] = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

/** Single mode: pressing one button releases the other, and every set is reported. */
export function Example() {
  const [log, setLog] = createSignal("bold pressed");
  return (
    <div class="stack">
      <ToggleGroup
        label="Text formatting"
        items={items}
        defaultValue={["bold"]}
        onChange={(values) =>
          setLog(values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed")
        }
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
