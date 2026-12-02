<!--
  The Vue version of components/select/react/multiple.tsx (select-multiple): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Select } from "@bevelo/vue";

  const log = ref("nothing chosen");
  const toppings = [
    { value: "cheese", label: "Cheese" },
    { value: "mushroom", label: "Mushroom" },
    { value: "olive", label: "Olive" },
    { value: "pepper", label: "Pepper" },
    { value: "anchovy", label: "Anchovy (out of stock)", disabled: true },
  ];

  function changed(value: string | string[] | null | undefined): void {
    log.value = Array.isArray(value) && value.length > 0 ? value.join(", ") : "nothing chosen";
  }
</script>

<template>
  <div class="stack">
    <Select
      label="Toppings"
      multiple
      :options="toppings"
      placeholder="Choose toppings"
      @change="changed"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
