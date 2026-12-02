// The Solid port of components/radio/react/rtl.tsx (radio-rtl): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Radio } from "@bevelo/solid";

const plans = [
  { value: "free", label: "Free" },
  { value: "standard", label: "Standard" },
  { value: "pro", label: "Pro" },
];

/** dir=rtl swaps the horizontal arrows; no provider is involved. */
export function Example() {
  const [value, setValue] = createSignal("standard");
  return (
    <div dir="rtl" class="stack">
      <Radio
        label="Plan"
        orientation="horizontal"
        value={value()}
        items={plans}
        onChange={setValue}
      />
      <p data-log>selected: {value()}</p>
    </div>
  );
}
