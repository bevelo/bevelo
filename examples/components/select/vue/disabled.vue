<!--
  The Vue version of components/select/react/disabled.tsx (select-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Select } from "@bevelo/vue";

  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];
</script>

<template>
  <Select label="Size" :options="sizes" default-value="large" disabled />
</template>
