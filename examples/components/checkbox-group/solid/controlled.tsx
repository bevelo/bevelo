// The Solid port of components/checkbox-group/react/controlled.tsx (checkbox-group-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { CheckboxGroup } from "@bevelo/solid";

const permissions = [
  { id: "read", label: "Read", description: "See the project and its history" },
  { id: "write", label: "Write", description: "Push commits and open pull requests" },
  { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
];

/** Controlled: host buttons write the same value the boxes report. */
export function Example() {
  const [value, setValue] = createSignal<string[]>(["read", "write"]);
  return (
    <div class="stack">
      <CheckboxGroup
        label="Permissions"
        items={permissions}
        value={value()}
        onChange={setValue}
      />
      <div class="row">
        <button type="button" onClick={() => setValue(permissions.map((item) => item.id))}>
          Select all
        </button>
        <button type="button" onClick={() => setValue([])}>
          Clear
        </button>
      </div>
      <p data-log>value: {value().length === 0 ? "nothing chosen" : value().join(", ")}</p>
    </div>
  );
}
