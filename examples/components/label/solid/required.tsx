// The Solid port of components/label/react/required.tsx (label-required): the same
// props and visible behaviour, using @bevelo/solid.
import { Input, Label } from "@bevelo/solid";

/** required marks the control; the label only draws the marker. */
export function Example() {
  return (
    <div class="stack">
      <Label label="Full name" for="label-required-name" required />
      <Input id="label-required-name" required autocomplete="name" />
      <p class="muted">The marker is visual only; the control carries required.</p>
    </div>
  );
}
