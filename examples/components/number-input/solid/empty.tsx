// The Solid port of components/number-input/react/empty.tsx (number-input-empty): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { NumberInput } from "@bevelo/solid";

/** Empty: an emptied or unparseable field commits undefined on blur. */
export function Example() {
  const [log, setLog] = createSignal("reported: no value");
  return (
    <div class="stack">
      <NumberInput
        label="Optional width"
        min={0}
        onChange={(next) => {
          setLog("reported: " + (next === undefined ? "no value" : String(next)));
        }}
      />
      <p data-log class="muted">{log()}</p>
    </div>
  );
}
