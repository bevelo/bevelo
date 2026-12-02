// The Solid port of components/checkbox-group/react/disabled.tsx (checkbox-group-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { CheckboxGroup } from "@bevelo/solid";

const items = [
  { id: "read", label: "Read", description: "See the project and its history" },
  { id: "write", label: "Write", description: "Push commits and open pull requests" },
  { id: "admin", label: "Admin", description: "Manage members, billing and settings", disabled: true },
];

/** Item disabled is skipped; the group switch disables every box at once. */
export function Example() {
  const [groupDisabled, setGroupDisabled] = createSignal(false);
  return (
    <div class="stack">
      <CheckboxGroup
        label="Permissions"
        items={items}
        defaultValue={["read"]}
        disabled={groupDisabled()}
      />
      <div class="row">
        <button type="button" onClick={() => setGroupDisabled((value) => !value)}>
          {groupDisabled() ? "Enable the group" : "Disable the group"}
        </button>
        <span class="muted">Admin is always disabled</span>
      </div>
    </div>
  );
}
