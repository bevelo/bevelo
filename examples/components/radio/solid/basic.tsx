// The Solid port of components/radio/react/basic.tsx (radio-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Field, FieldLabel, Radio } from "@bevelo/solid";

const speeds = [
  { value: "standard", label: "Standard" },
  { value: "express", label: "Express" },
  { value: "overnight", label: "Overnight" },
];

export function Example() {
  return (
    <Field>
      <FieldLabel>Shipping speed</FieldLabel>
      <Radio defaultValue="standard" items={speeds} />
    </Field>
  );
}
