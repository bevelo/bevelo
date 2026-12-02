// The Solid port of components/field/react/basic.tsx (field-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Field } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const control: Child[] = [
  {
    tag: "input",
    attrs: {
      type: "email",
      id: "account-email",
      name: "email",
      autocomplete: "email",
      required: true,
      "aria-describedby": "account-email-hint",
    },
  },
];

/** The field names and describes a control the host owns. */
export function Example() {
  return (
    <Field
      id="account-email"
      label="Email"
      hint="We use it for sign-in only."
      required
      children={control}
    />
  );
}
