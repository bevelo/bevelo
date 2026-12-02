<!--
  The Svelte port of components/select/react/multiple.tsx (select-multiple): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Select } from "@bevelo/svelte";

  let log = $state("nothing chosen");

  const toppings = [
    { value: "cheese", label: "Cheese" },
    { value: "mushroom", label: "Mushroom" },
    { value: "olive", label: "Olive" },
    { value: "pepper", label: "Pepper" },
    { value: "anchovy", label: "Anchovy (out of stock)", disabled: true },
  ];

  function changed(value: string | string[] | null | undefined): void {
    log = Array.isArray(value) && value.length > 0 ? value.join(", ") : "nothing chosen";
  }
</script>

<div class="stack">
  <Select
    label="Toppings"
    multiple
    options={toppings}
    placeholder="Choose toppings"
    onChange={changed}
  />
  <p data-log>{log}</p>
</div>
