<!--
  The Vue version of components/waterfall/react/columns.tsx (waterfall-columns): the same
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
    <p class="muted">columns=&quot;{0}&quot;, three items</p>
    <Waterfall label="One column" :items="samples" :columns="0" :gap="8" :children="cards" />
    <p class="muted">columns=&quot;{4}&quot;, the same three items</p>
    <Waterfall label="Four columns" :items="samples" :columns="4" :gap="8" :children="cards" />
  </div>
</template>
