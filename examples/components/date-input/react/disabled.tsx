"use client"

import { DateInput } from "@bevelo/react/date-input"
import { Field, FieldLabel } from "@bevelo/react/field"

function Example() {
  return (
    <Field>
      <FieldLabel>Start date</FieldLabel>
      <DateInput defaultValue="2026-11-02" disabled />
    </Field>
  )
}

export { Example }
