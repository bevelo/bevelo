// The Solid port of components/listbox/react/basic.tsx (listbox-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Field, FieldDescription, FieldLabel, Listbox } from "@bevelo/solid";
import type { ListboxOption } from "@bevelo/core";

const topics: readonly ListboxOption[] = [
  { value: "comments", label: "Comments" },
  { value: "mentions", label: "Mentions" },
  { value: "reactions", label: "Reactions" },
  { value: "sign-ins", label: "New sign-ins" },
  { value: "billing", label: "Billing" },
];

export function Example() {
  return (
    <Field>
      <FieldLabel>Email me about</FieldLabel>
      <Listbox multiple indicator defaultValue={["mentions"]} options={topics} />
      <FieldDescription>Hold Shift to select a range, or Ctrl or ⌘ to add one.</FieldDescription>
    </Field>
  );
}
