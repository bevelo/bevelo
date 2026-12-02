"use client"

import { Field, FieldError, FieldLabel } from "@bevelo/react/field"
import { OTPInput, OTPInputGroup, OTPInputSlot } from "@bevelo/react/otp-input"
import * as React from "react"

function Example() {
  const [invalid, setInvalid] = React.useState(true)
  const [code, setCode] = React.useState("482913")

  return (
    <Field invalid={invalid}>
      <FieldLabel>Verification code</FieldLabel>
      <OTPInput
        value={code}
        onValueChange={(next) => {
          setCode(next)
          setInvalid(false)
        }}
      >
        <OTPInputGroup>
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <OTPInputSlot key={index} index={index} />
          ))}
        </OTPInputGroup>
      </OTPInput>
      <FieldError>That code has expired. Request a new one.</FieldError>
    </Field>
  )
}

export { Example }
