// The Solid port of components/slider/react/step.tsx (slider-step): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Slider } from "@bevelo/solid";

/** Controlled, min 0 max 1 step 0.1: every settled value keeps one decimal. */
export function Example() {
  const [value, setValue] = createSignal(0.4);
  return (
    <div class="stack">
      <Slider
        label="Completion"
        min={0}
        max={1}
        step={0.1}
        value={value()}
        onChange={setValue}
      />
      <p data-log>value: {value().toFixed(1)}</p>
    </div>
  );
}
