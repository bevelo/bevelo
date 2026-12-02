<!--
  The Vue version of components/waterfall/react/gap.tsx (waterfall-gap): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Waterfall } from "@bevelo/vue";
  import type { Child, WaterfallItem } from "@bevelo/core";

  const samples: WaterfallItem[] = [
    { id: "one", height: 60 },
    { id: "two", height: 78 },
    { id: "three", height: 44 },
  ];
  const cards: Child[] = samples.map((item) => ({
    tag: "div",
    attrs: {
      style:
        "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
    },
    children: [item.id],
  }));
</script>

<template>
  <div class="stack">
    <p class="muted">gap=&quot;{0}&quot;</p>
    <Waterfall label="Tight" :items="samples" :columns="2" :gap="0" :children="cards" />
    <p class="muted">gap=&quot;{24}&quot;</p>
    <Waterfall label="Loose" :items="samples" :columns="2" :gap="24" :children="cards" />
  </div>
</template>
