// The Solid port of components/progress/react/zero.tsx (progress-zero): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Button, Progress } from "@bevelo/solid";

/** A bar that starts at 0: zero is its own state, not the indeterminate one. */
export function Example() {
  const [value, setValue] = createSignal(0);
  return (
    <div class="stack">
      <Progress value={value()} label="Indexing files" showValue />
      <div class="row">
        <Button
          label="Advance 25"
          onClick={() => setValue((current) => Math.min(100, current + 25))}
        />
        <Button label="Reset" onClick={() => setValue(0)} />
      </div>
      <p data-log>value: {value()}</p>
    </div>
  );
}
