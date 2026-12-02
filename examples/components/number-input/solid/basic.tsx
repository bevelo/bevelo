// The Solid port of components/number-input/react/basic.tsx (number-input-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { NumberInput } from "@bevelo/solid";

function show(value: number | undefined): string {
  return value === undefined ? "nothing" : String(value);
}

/** Uncontrolled: the field keeps its value, arrows and typing are both reported. */
export function Example() {
  const [value, setValue] = createSignal<number | undefined>(3);
  return (
    <div class="stack">
      <NumberInput label="Seats" defaultValue={3} min={1} max={8} onChange={setValue} />
      <p data-log class="muted">reported: {show(value())}</p>
    </div>
  );
}
