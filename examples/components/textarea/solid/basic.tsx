// The Solid port of components/textarea/react/basic.tsx (textarea-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Field, FieldLabel, Textarea } from "@bevelo/solid";

export function Example() {
  return (
    <Field>
      <FieldLabel>Message</FieldLabel>
      <Textarea name="message" placeholder="Type your message here…" />
    </Field>
  );
}
