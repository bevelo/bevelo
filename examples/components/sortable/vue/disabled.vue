<!--
  The Vue version of components/sortable/react/disabled.tsx (sortable-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Sortable } from "@bevelo/vue";

  interface Row {
    id: string;
    label: string;
  }

  const rows: Row[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Review the tokens" },
    { id: "motion", label: "Tune the motion" },
    { id: "release", label: "Cut the release" },
  ];
</script>

<template>
  <Sortable label="Locked order" :items="rows" disabled />
</template>
