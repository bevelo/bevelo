<!--
  The Svelte port of components/select/react/groups.tsx (select-groups): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Select } from "@bevelo/svelte";

  let log = $state("nothing chosen");

  const produce = [
    { value: "apple", label: "Apple", group: "Fruit" },
    { value: "pear", label: "Pear", group: "Fruit" },
    { value: "carrot", label: "Carrot", group: "Vegetables" },
    { value: "leek", label: "Leek", group: "Vegetables" },
  ];

  function changed(value: string | string[] | null | undefined): void {
    log = value === undefined ? "nothing chosen" : String(value);
  }
</script>

<div class="stack">
  <Select
    label="Produce"
    options={produce}
    placeholder="Pick one"
    placement="bottom-start"
    onChange={changed}
  />
  <p data-log>{log}</p>
</div>
