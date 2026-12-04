<!--
  The Vue version of components/segmented-control/react/basic.tsx (segmented-control-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Field, SegmentedControl } from "@bevelo/vue";

  const views = [
    { value: "list", label: "List" },
    { value: "grid", label: "Grid" },
    { value: "board", label: "Board" },
  ];
</script>

<template>
  <Field label="View">
    <SegmentedControl default-value="list" :items="views" indicator />
  </Field>
</template>
