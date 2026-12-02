// The Solid port of components/checkbox-group/react/basic.tsx (checkbox-group-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { CheckboxGroup } from "@bevelo/solid";
import type { CheckboxGroupItem } from "@bevelo/core";

const permissions: readonly CheckboxGroupItem[] = [
  { id: "read", label: "Read", description: "See the project and its history" },
  { id: "write", label: "Write", description: "Push commits and open pull requests" },
  { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
];

/** Uncontrolled: the reported list is always in item order, never click order. */
export function Example() {
  const [value, setValue] = createSignal<string[]>(["read"]);
  return (
    <div class="stack">
      <CheckboxGroup
        label="Permissions"
        items={permissions}
        defaultValue={["read"]}
        onChange={setValue}
      />
      <p data-log>value: {value().length === 0 ? "nothing chosen" : value().join(", ")}</p>
    </div>
  );
}
