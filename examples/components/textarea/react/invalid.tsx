import { Field, FieldError, FieldLabel } from "@bevelo/react/field"
import { Textarea } from "@bevelo/react/textarea"

function Example() {
  return (
    <Field invalid>
      <FieldLabel>Review</FieldLabel>
      <Textarea defaultValue="Great." />
      <FieldError match>Write at least 20 characters.</FieldError>
    </Field>
  )
}

export { Example }
