// The Solid port of components/slider/react/rtl.tsx (slider-rtl): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Slider } from "@bevelo/solid";

/** dir="rtl" swaps the horizontal arrows and counts the drag from the right. */
export function Example() {
  const [value, setValue] = createSignal(30);
  return (
    <div dir="rtl" class="stack">
      <Slider label="Volume" value={value()} step={10} onChange={setValue} />
      <p data-log>value: {value()}</p>
    </div>
  );
}
