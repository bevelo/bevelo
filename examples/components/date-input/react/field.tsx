"use client"

import { DateInput } from "@bevelo/react/date-input"
import { Field, FieldDescription, FieldLabel } from "@bevelo/react/field"

function Example() {
  return (
    <Field>
      <FieldLabel>Birthday</FieldLabel>
      <DateInput name="birthday" />
      <FieldDescription>We send a card on the day.</FieldDescription>
    </Field>
  )
}

export { Example }
