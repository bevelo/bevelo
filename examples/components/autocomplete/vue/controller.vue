<!--
  The Vue version of components/autocomplete/react/controller.tsx (autocomplete-controller): the same
  props and visible behaviour, using @bevelo/vue. The component's exposed `api`
  is the controller.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Autocomplete } from "@bevelo/vue";
  import type { AutocompleteApi } from "@bevelo/vue";

  const fruits = [
    "Apple", "Apricot", "Avocado", "Banana", "Blackberry", "Blueberry", "Cherry", "Grape",
    "Lemon", "Mango", "Orange", "Peach", "Pear", "Pineapple", "Strawberry",
  ];
  const fruit = ref<{ api: AutocompleteApi } | null>(null);
</script>

<template>
  <div data-slot="stack">
    <div data-slot="controls">
      <button type="button" data-size="sm" @click="fruit?.api.open()">Open</button>
      <button type="button" data-size="sm" @click="fruit?.api.setValue('Pea')">Type “Pea”</button>
      <button type="button" data-size="sm" @click="fruit?.api.clear()">Clear</button>
      <button type="button" data-size="sm" @click="fruit?.api.focus()">Focus</button>
    </div>
    <Autocomplete ref="fruit" label="Fruit" show-label :options="fruits" empty-text="No fruits found." />
  </div>
</template>
