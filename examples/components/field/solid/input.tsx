// The Solid port of components/field/react/input.tsx (field-input): the
// composed parts, with `FieldControl` wired to the caption and the hint.
import { Field, FieldControl, FieldDescription, FieldLabel } from "@bevelo/solid";

/** A composed field around the host's own input. */
export function Example() {
  return (
    <div data-slot="stack">
      <Field>
        <FieldLabel>Username</FieldLabel>
        <FieldControl name="username" placeholder="hollis" autocomplete="username" />
        <FieldDescription>Choose a unique username for your account.</FieldDescription>
      </Field>
    </div>
  );
}
