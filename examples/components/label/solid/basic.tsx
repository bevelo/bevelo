// The Solid port of components/label/react/basic.tsx (label-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Input, Label } from "@bevelo/solid";

/** The label names a control the host places; both use one id. */
export function Example() {
  return (
    <div class="stack">
      <Label label="Email address" for="label-basic-email" />
      <Input id="label-basic-email" type="email" placeholder="you@example.com" />
    </div>
  );
}
