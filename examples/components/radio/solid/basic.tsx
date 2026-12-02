// The Solid port of components/radio/react/basic.tsx (radio-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Radio } from "@bevelo/solid";

const plans = [
  { value: "free", label: "Free" },
  { value: "standard", label: "Standard" },
  { value: "pro", label: "Pro" },
];

/** Uncontrolled group: ArrowUp/ArrowDown walk the list, wrapping at the ends. */
export function Example() {
  const [log, setLog] = createSignal("Standard is selected at the start");
  return (
    <div class="stack">
      <Radio
        label="Plan"
        defaultValue="standard"
        items={plans}
        onChange={(next) => setLog("last change: " + next)}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
