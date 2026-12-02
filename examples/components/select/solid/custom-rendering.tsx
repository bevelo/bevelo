// The Solid port of components/select/react/custom-rendering.tsx (select-custom-rendering):
// the same props and visible behaviour, using @bevelo/solid.
import { Show } from "solid-js";
import { Select } from "@bevelo/solid";

const members = [
  { value: "hollis", name: "Hollis Grant", email: "hollis@example.com" },
  { value: "ines", name: "Inès Moreau", email: "ines@example.com" },
  { value: "kofi", name: "Kofi Mensah", email: "kofi@example.com" },
  { value: "wren", name: "Wren Takahashi", email: "wren@example.com" },
];
const options = members.map((member) => ({
  value: member.value,
  label: member.name,
  disabled: member.value === "wren",
}));
const emailOf = (value: string): string => members.find((member) => member.value === value)?.email ?? "";

export function Example() {
  return (
    <Select
      label="Reviewer"
      defaultValue="hollis"
      options={options}
      selection={(state) => (
        <>
          <span data-slot="badge">{state.label.slice(0, 1)}</span>
          {state.label}
        </>
      )}
      item={(row) => (
        <>
          <span data-slot="badge">{row.option.label.slice(0, 1)}</span>
          <span data-slot="stack">
            {row.option.label}
            <span data-slot="hint">{row.disabled ? "Out of office" : emailOf(row.option.value)}</span>
          </span>
          <Show when={row.selected}>
            <span aria-hidden="true">✓</span>
          </Show>
        </>
      )}
    />
  );
}
