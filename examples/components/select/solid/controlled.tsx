// The Solid port of components/select/react/controlled.tsx (select-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Select } from "@bevelo/solid";

const sizes = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

/** Controlled: null is the empty selection; undefined would be uncontrolled. */
export function Example() {
  const [value, setValue] = createSignal<string | string[] | null>("small");
  return (
    <div class="stack">
      <Select
        label="Controlled size"
        options={sizes}
        value={value() ?? undefined}
        onChange={(next) => setValue(next ?? null)}
      />
      <p data-log>value: {value() === null ? "nothing selected" : String(value())}</p>
    </div>
  );
}
