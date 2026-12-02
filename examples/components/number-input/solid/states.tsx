// The Solid port of components/number-input/react/states.tsx (number-input-states): the same
// props and visible behaviour, using @bevelo/solid.
import { NumberInput } from "@bevelo/solid";

/** disabled and readOnly both refuse steps; only disabled leaves the tab order. */
export function Example() {
  return (
    <div class="stack">
      <NumberInput label="Disabled quantity" defaultValue={5} disabled />
      <p class="muted">disabled: no focus, no steps.</p>
      <NumberInput label="Read-only tax rate" defaultValue={20} readOnly />
      <p class="muted">readOnly: focusable, value kept, still refuses steps.</p>
    </div>
  );
}
