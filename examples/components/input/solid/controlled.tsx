// The Solid port of components/input/react/controlled.tsx (input-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Input } from "@bevelo/solid";

/** Controlled, digits only: anything else is reported, refused and rewritten. */
export function Example() {
  const [value, setValue] = createSignal("42");
  return (
    <div class="stack">
      <Input
        label="Quantity"
        inputMode="numeric"
        value={value()}
        onChange={(next) => {
          if (/^d*$/.test(next)) {
            setValue(next);
          }
        }}
      />
      <p class="muted" data-log>value prop "{value()}"</p>
    </div>
  );
}
