// The Solid port of components/field/react/disabled.tsx (field-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Field } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const control: Child[] = [
  {
    tag: "input",
    attrs: {
      id: "workspace-name",
      value: "acme",
      readonly: true,
      disabled: true,
      "aria-describedby": "workspace-name-hint",
    },
  },
];

/** The field disables its caption; the control is the host's to disable too. */
export function Example() {
  return (
    <Field
      id="workspace-name"
      label="Workspace name"
      hint="Read-only for the free plan."
      disabled
      children={control}
    />
  );
}
