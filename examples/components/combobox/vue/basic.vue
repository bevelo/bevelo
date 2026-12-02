<!--
  The Vue version of components/combobox/react/basic.tsx (combobox-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Combobox } from "@bevelo/vue";

  const options = [
    { value: "apple", label: "Apple" },
    { value: "banana", label: "Banana" },
    { value: "cherry", label: "Cherry" },
    { value: "durian", label: "Durian", disabled: true },
  ];
  const value = ref("banana");

  function changed(next: string): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <Combobox
      label="Fruit"
      default-value="banana"
      :options="options"
      @change="changed"
    />
    <p class="muted" data-log>value: {{ value }}</p>
  </div>
</template>
