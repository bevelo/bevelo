// The Solid port of components/number-input/react/decimal.tsx (number-input-decimal): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { NumberInput } from "@bevelo/solid";

/** Controlled decimals: the host writes back what onChange reports. */
export function Example() {
  const [value, setValue] = createSignal<number | undefined>(0.5);
  const [log, setLog] = createSignal("reported: 0.5");
  return (
    <div class="stack">
      <NumberInput
        label="Opacity"
        value={value()}
        step={0.1}
        min={0}
        max={1}
        onChange={(next) => {
          setValue(next);
          setLog("reported: " + (next === undefined ? "no value" : String(next)));
        }}
      />
      <p data-log class="muted">{log()}</p>
    </div>
  );
}
