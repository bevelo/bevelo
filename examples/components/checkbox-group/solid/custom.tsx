// The Solid port of components/checkbox-group/react/custom.tsx (checkbox-group-custom): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { icon } from "@bevelo/icons";
import { CheckboxGroup } from "@bevelo/solid";

const items = [
  { id: "read", label: "Read", icon: [icon("eye")] },
  { id: "write", label: "Write", icon: [icon("edit")] },
];

/** icon is a description slot: aria-hidden decoration beside the label. */
export function Example() {
  const [value, setValue] = createSignal<string[]>(["write"]);
  return (
    <div class="stack">
      <CheckboxGroup
        label="Abilities"
        items={items}
        value={value()}
        onChange={setValue}
      />
      <p data-log>value: {value().join(", ") || "nothing chosen"}</p>
    </div>
  );
}
