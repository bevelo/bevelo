// The Solid port of components/radio/react/controlled.tsx (radio-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Button, Radio } from "@bevelo/solid";

const plans = [
  { value: "free", label: "Free" },
  { value: "standard", label: "Standard" },
  { value: "pro", label: "Pro" },
];

/** Controlled: clearing the host value leaves no radio checked, one tab stop stays. */
export function Example() {
  const [value, setValue] = createSignal("free");
  return (
    <div class="stack">
      <Radio label="Plan" value={value()} items={plans} onChange={setValue} />
      <div class="row">
        <Button label="Clear selection" onClick={() => setValue("")} />
      </div>
      <p data-log>{value() === "" ? "nothing selected" : "selected: " + value()}</p>
    </div>
  );
}
