<!--
  The Vue version of components/scroll-area/react/vertical.tsx (scroll-area-vertical): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { ScrollArea } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const rows: Child[] = Array.from({ length: 24 }, (_, index) => ({
    tag: "p",
    children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
  }));
  const log = ref("no scroll yet");

  function changed(position: { x: number; y: number }): void {
    log.value = "scrolled to " + Math.round(position.y) + "px";
  }
</script>

<template>
  <div class="stack">
    <div :style="{ height: '180px', width: '260px' }">
      <ScrollArea label="Activity log" :children="rows" @scroll="changed" />
    </div>
    <p data-log>{{ log }}</p>
  </div>
</template>
