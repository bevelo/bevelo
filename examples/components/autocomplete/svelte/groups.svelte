<!--
  The Svelte port of components/autocomplete/react/groups.tsx (autocomplete-groups): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Autocomplete } from "@bevelo/svelte";

  const fruitGroups = [
    { type: "group" as const, label: "Tree fruits", items: ["Apple", "Apricot", "Cherry", "Lemon", "Peach", "Pear"] },
    { type: "separator" as const },
    { type: "group" as const, label: "Berries", items: ["Blackberry", "Blueberry", "Grape", "Strawberry"] },
    { type: "separator" as const },
    { type: "group" as const, label: "Tropical", items: ["Avocado", "Banana", "Mango", "Pineapple"] },
  ];
</script>

<Autocomplete label="Fruit" showLabel placeholder="e.g. Pear" items={fruitGroups} emptyText="No fruits found." />
