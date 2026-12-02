<!--
  The Vue version of components/select/react/groups.tsx (select-groups): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Select } from "@bevelo/vue";

  const log = ref("nothing chosen");
  const produce = [
    { value: "apple", label: "Apple", group: "Fruit" },
    { value: "pear", label: "Pear", group: "Fruit" },
    { value: "carrot", label: "Carrot", group: "Vegetables" },
    { value: "leek", label: "Leek", group: "Vegetables" },
  ];

  function changed(value: string | string[] | null | undefined): void {
    log.value = value === undefined ? "nothing chosen" : String(value);
  }
</script>

<template>
  <div class="stack">
    <Select
      label="Produce"
      :options="produce"
      placeholder="Pick one"
      placement="bottom-start"
      @change="changed"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
