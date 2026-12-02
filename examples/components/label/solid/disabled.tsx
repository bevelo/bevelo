// The Solid port of components/label/react/disabled.tsx (label-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Input, Label } from "@bevelo/solid";

/** The label swallows its click so the words cannot reach a disabled control. */
export function Example() {
  return (
    <div class="stack">
      <Label label="Account number" for="label-disabled-account" disabled />
      <Input id="label-disabled-account" defaultValue="GB29 NWBK 6016 1331" disabled />
    </div>
  );
}
