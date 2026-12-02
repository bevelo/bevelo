<!--
  The Vue version of components/select/react/basic.tsx (select-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Select } from "@bevelo/vue";

  const log = ref("medium selected");
  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];

  function changed(value: string | string[] | null | undefined): void {
    log.value = "value: " + (value === null || value === undefined ? "cleared" : value);
  }

  function opened(open: boolean): void {
    log.value = open ? "panel opened" : "panel closed";
  }

  function cleared(): void {
    log.value = "cleared through the clear button";
  }
</script>

<template>
  <div class="stack">
    <Select
      label="Size"
      :options="sizes"
      default-value="medium"
      clearable
      @change="changed"
      @open-change="opened"
      @clear="cleared"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
