<!--
  The Vue version of components/autocomplete/react/groups.tsx (autocomplete-groups): the same
  props and visible behaviour, using @bevelo/vue: `items` carries the groups and
  the separators between them.
-->
<script setup lang="ts">
  import { Autocomplete } from "@bevelo/vue";
  import type { AutocompleteItem } from "@bevelo/vue";

  const fruitGroups: AutocompleteItem[] = [
    { type: "group", label: "Tree fruits", items: ["Apple", "Apricot", "Cherry", "Lemon", "Peach", "Pear"] },
    { type: "separator" },
    { type: "group", label: "Berries", items: ["Blackberry", "Blueberry", "Grape", "Strawberry"] },
    { type: "separator" },
    { type: "group", label: "Tropical", items: ["Avocado", "Banana", "Mango", "Pineapple"] },
  ];
</script>

<template>
  <Autocomplete label="Fruit" show-label :items="fruitGroups" empty-text="No fruits found." />
</template>
