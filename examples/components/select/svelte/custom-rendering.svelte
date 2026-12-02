<!--
  The Svelte port of components/select/react/custom-rendering.tsx (select-custom-rendering): the
  same props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Select } from "@bevelo/svelte";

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

  const emailOf = (value: string): string =>
    members.find((member) => member.value === value)?.email ?? "";
</script>

<Select label="Reviewer" {options} defaultValue="hollis">
  {#snippet selection(state)}<span data-slot="badge">{state.label.slice(0, 1)}</span>{state.label}{/snippet}
  {#snippet item(option, state)}
    <span data-slot="badge">{option.label.slice(0, 1)}</span>
    <span data-slot="stack">
      {option.label}
      <span data-slot="hint">{state.disabled ? "Out of office" : emailOf(option.value)}</span>
    </span>
  {/snippet}
</Select>
