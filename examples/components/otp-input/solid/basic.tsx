// The Solid port of components/otp-input/react/basic.tsx (otp-input-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Field, FieldLabel, OtpInput } from "@bevelo/solid";

export function Example() {
  return (
    <Field>
      <FieldLabel>Verification code</FieldLabel>
      <OtpInput length={6} groupSize={3} />
    </Field>
  );
}
