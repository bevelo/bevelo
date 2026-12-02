// The Solid port of components/slider/react/basic.tsx (slider-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Slider } from "@bevelo/solid";

/** Controlled: the host owns the value and writes each settled report back. */
export function Example() {
  const [value, setValue] = createSignal(30);
  return (
    <div class="stack">
      <Slider label="Volume" value={value()} step={5} onChange={setValue} />
      <p data-log>value: {value()}</p>
    </div>
  );
}
