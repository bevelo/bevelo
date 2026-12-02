// The Solid port of components/radio/react/horizontal.tsx (radio-horizontal): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Radio } from "@bevelo/solid";

const sizes = [
  { value: "s", label: "Small" },
  { value: "m", label: "Medium" },
  { value: "l", label: "Large" },
  { value: "xl", label: "Extra large" },
];

/** Horizontal: ArrowLeft/ArrowRight move and select; the vertical arrows idle. */
export function Example() {
  const [value, setValue] = createSignal("m");
  return (
    <div class="stack">
      <Radio
        label="T-shirt size"
        orientation="horizontal"
        value={value()}
        items={sizes}
        onChange={setValue}
      />
      <p data-log>selected: {value()}</p>
    </div>
  );
}
