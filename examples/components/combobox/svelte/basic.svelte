<!--
  The Svelte port of components/combobox/react/basic.tsx (combobox-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Combobox } from "@bevelo/svelte";
  import type { ListboxOption } from "@bevelo/core";

  const options: readonly ListboxOption[] = [
    { value: "apple", label: "Apple" },
    { value: "banana", label: "Banana" },
    { value: "cherry", label: "Cherry" },
    { value: "durian", label: "Durian", disabled: true },
  ];
  let value = $state<string | undefined>("banana");
</script>

<div class="stack">
  <Combobox label="Fruit" bind:value {options} />
  <p class="muted" data-log>value: {value ?? ""}</p>
</div>
