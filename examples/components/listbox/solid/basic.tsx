// The Solid port of components/listbox/react/basic.tsx (listbox-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Listbox } from "@bevelo/solid";
import type { ListboxOption } from "@bevelo/core";

const options: readonly ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "pear", label: "Pear" },
  { value: "plum", label: "Plum" },
  { value: "peach", label: "Peach" },
];

/** Uncontrolled: the listbox keeps the selection and every choice is reported. */
export function Example() {
  const [value, setValue] = createSignal("nothing selected");
  return (
    <div class="stack">
      <Listbox
        label="Fruit"
        options={options}
        onChange={(next) => {
          if (Array.isArray(next)) {
            setValue(next.length === 0 ? "nothing selected" : next.join(", "));
          } else {
            setValue(next === undefined ? "nothing selected" : next);
          }
        }}
      />
      <p data-log class="muted">{value()}</p>
    </div>
  );
}
