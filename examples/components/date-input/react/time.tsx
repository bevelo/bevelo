"use client"

import { Field, FieldLabel } from "@bevelo/react/field"
import { TimeInput } from "@bevelo/react/time-input"

function Example() {
  return (
    <Field>
      <FieldLabel>Meeting time</FieldLabel>
      <TimeInput defaultValue="09:30" />
    </Field>
  )
}

export { Example }
