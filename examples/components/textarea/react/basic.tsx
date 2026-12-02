import { Field, FieldLabel } from "@bevelo/react/field"
import { Textarea } from "@bevelo/react/textarea"

function Example() {
  return (
    <Field name="message">
      <FieldLabel>Message</FieldLabel>
      <Textarea placeholder="Type your message here…" />
    </Field>
  )
}

export { Example }
