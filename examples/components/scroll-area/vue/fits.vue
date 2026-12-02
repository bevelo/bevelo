<!--
  The Vue version of components/scroll-area/react/fits.tsx (scroll-area-fits): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { ScrollArea } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const rows: Child[] = Array.from({ length: 2 }, (_, index) => ({
    tag: "p",
    children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
  }));
  const log = ref("at rest");

  function changed(position: { x: number; y: number }): void {
    log.value = "x " + position.x + ", y " + position.y;
  }
</script>

<template>
  <div class="stack">
    <div :style="{ height: '140px', width: '260px' }">
      <ScrollArea label="Short content" :children="rows" @scroll="changed" />
    </div>
    <p data-log>{{ log }}</p>
  </div>
</template>
