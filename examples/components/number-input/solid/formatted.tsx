// The Solid port of components/number-input/react/formatted.tsx (number-input-formatted): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { NumberInput } from "@bevelo/solid";

function format(amount: number): string {
  return "GBP " + amount.toFixed(2);
}

function parse(text: string): number | undefined {
  const cleaned = text.replace(/[^0-9.-]/g, "");
  const parsed = Number(cleaned);
  return cleaned === "" || !Number.isFinite(parsed) ? undefined : parsed;
}

/** format writes, parse reads: the field can show a symbol Number() would refuse. */
export function Example() {
  const [value, setValue] = createSignal<number | undefined>(12.5);
  const [log, setLog] = createSignal("reported: 12.5");
  return (
    <div class="stack">
      <NumberInput
        label="Price"
        value={value()}
        step={0.25}
        min={0}
        format={format}
        parse={parse}
        onChange={(next) => {
          setValue(next);
          setLog("reported: " + (next === undefined ? "no value" : String(next)));
        }}
      />
      <p data-log class="muted">{log()}</p>
    </div>
  );
}
