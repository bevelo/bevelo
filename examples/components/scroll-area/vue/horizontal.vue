<!--
  The Vue version of components/scroll-area/react/horizontal.tsx (scroll-area-horizontal): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ScrollArea } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const wideRows: Child[] = Array.from({ length: 8 }, (_, index) => ({
    tag: "p",
    children: ["row-" + String(index + 1) + "-" + "0123456789".repeat(4)],
  }));
</script>

<template>
  <div style="width: 280px">
    <ScrollArea label="Wide data" orientation="horizontal" :children="wideRows" />
  </div>
</template>
