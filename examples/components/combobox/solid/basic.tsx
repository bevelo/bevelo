// The Solid port of components/combobox/react/basic.tsx (combobox-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Combobox } from "@bevelo/solid";
import type { ListboxOption } from "@bevelo/core";

const options: readonly ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
  { value: "durian", label: "Durian", disabled: true },
];

/** Uncontrolled: the input text and the selection are the combobox's own. */
export function Example() {
  const [value, setValue] = createSignal("banana");
  return (
    <div class="stack">
      <Combobox label="Fruit" defaultValue="banana" options={options} onChange={setValue} />
      <p class="muted" data-log>value: {value()}</p>
    </div>
  );
}
