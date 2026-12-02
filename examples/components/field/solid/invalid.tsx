// The Solid port of components/field/react/invalid.tsx (field-invalid): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Field } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

/** Error beside a hint: describedBy names both, hint first. */
export function Example() {
  const [value, setValue] = createSignal("4242");
  const invalid = () => value().length < 16;
  const control = (): Child[] => [
    {
      tag: "input",
      attrs: {
        id: "card-number",
        name: "card-number",
        inputmode: "numeric",
        autocomplete: "cc-number",
        "aria-invalid": invalid() ? "true" : undefined,
        "aria-describedby": invalid()
          ? "card-number-hint card-number-error"
          : "card-number-hint",
      },
      on: {
        input: (event) => {
          if (event.target instanceof HTMLInputElement) {
            setValue(event.target.value);
          }
        },
      },
    },
  ];
  return (
    <Field
      id="card-number"
      label="Card number"
      hint="16 digits, no spaces."
      error={invalid() ? "That is not 16 digits." : ""}
      invalid={invalid()}
      children={control()}
    />
  );
}
