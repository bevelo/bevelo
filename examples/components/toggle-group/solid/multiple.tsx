// The Solid port of components/toggle-group/react/multiple.tsx (toggle-group-multiple): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { ToggleGroup } from "@bevelo/solid";

const formatting = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

/** multiple: the value is a set and every button toggles independently. */
export function Example() {
  const [log, setLog] = createSignal("bold + underline pressed");
  return (
    <div class="stack">
      <ToggleGroup
        label="Text style"
        type="multiple"
        items={formatting}
        defaultValue={["bold", "underline"]}
        onChange={(values) =>
          setLog(values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed")
        }
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
