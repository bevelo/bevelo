import { Field, FieldLabel } from "@bevelo/react/field"
import { Textarea } from "@bevelo/react/textarea"

function Example() {
  return (
    <Field disabled>
      <FieldLabel>Reply</FieldLabel>
      <Textarea defaultValue="Replies are closed for this thread." />
    </Field>
  )
}

export { Example }
