<!--
  The Svelte port of components/select/react/controlled.tsx (select-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Select } from "@bevelo/svelte";

  let value = $state<string | string[] | null>("small");

  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];
</script>

<div class="stack">
  <Select
    label="Controlled size"
    options={sizes}
    value={value ?? undefined}
    onChange={(next) => (value = next ?? null)}
  />
  <p data-log>value: {value === null ? "nothing selected" : String(value)}</p>
</div>
