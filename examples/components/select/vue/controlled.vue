<!--
  The Vue version of components/select/react/controlled.tsx (select-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Select } from "@bevelo/vue";

  const value = ref<string | string[] | null>("small");
  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];
</script>

<template>
  <div class="stack">
    <Select
      label="Controlled size"
      :options="sizes"
      :value="value ?? undefined"
      @change="(next) => (value = next ?? null)"
    />
    <p data-log>value: {{ value === null ? "nothing selected" : value }}</p>
  </div>
</template>
