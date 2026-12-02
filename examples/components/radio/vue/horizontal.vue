<!--
  The Vue version of components/radio/react/horizontal.tsx (radio-horizontal): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Radio } from "@bevelo/vue";

  const value = ref("m");
  const sizes = [
    { value: "s", label: "Small" },
    { value: "m", label: "Medium" },
    { value: "l", label: "Large" },
    { value: "xl", label: "Extra large" },
  ];
</script>

<template>
  <div class="stack">
    <Radio
      label="T-shirt size"
      orientation="horizontal"
      v-model="value"
      :items="sizes"
    />
    <p data-log>selected: {{ value }}</p>
  </div>
</template>
