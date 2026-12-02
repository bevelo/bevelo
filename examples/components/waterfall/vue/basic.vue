<!--
  The Vue version of components/waterfall/react/basic.tsx (waterfall-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Waterfall } from "@bevelo/vue";
  import type { Child, WaterfallItem } from "@bevelo/core";

  const notes: WaterfallItem[] = [
    { id: "welcome", height: 96 },
    { id: "release", height: 140 },
    { id: "design", height: 72 },
    { id: "api", height: 112 },
    { id: "keyboard", height: 160 },
    { id: "testing", height: 84 },
  ];
  const cards: Child[] = notes.map((note) => ({
    tag: "div",
    attrs: {
      style:
        "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
    },
    children: [note.id],
  }));
</script>

<template>
  <Waterfall label="Notes" :items="notes" :columns="2" :gap="8" :children="cards" />
</template>
