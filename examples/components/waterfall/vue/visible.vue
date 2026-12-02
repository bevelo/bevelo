<!--
  The Vue version of components/waterfall/react/visible.tsx (waterfall-visible): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Waterfall } from "@bevelo/vue";
  import type { Child, WaterfallItem } from "@bevelo/core";

  const archive: WaterfallItem[] = Array.from({ length: 12 }, (_, index) => ({
    id: "note-" + String(index + 1),
    height: 110,
  }));
  const cards: Child[] = archive.map((item) => ({
    tag: "div",
    attrs: {
      style:
        "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
    },
    children: [item.id],
  }));
  const visible = ref("nothing reported yet");

  function changed(ids: string[]): void {
    visible.value = ids.length === 0 ? "nothing visible" : ids.join(", ");
  }
</script>

<template>
  <div class="stack">
    <div :style="{ display: 'grid', gridTemplateRows: 'minmax(0, 1fr)', height: '200px' }">
      <Waterfall
        label="Archive"
        :items="archive"
        :columns="2"
        :gap="8"
        :children="cards"
        @visible-change="changed"
      />
    </div>
    <p class="muted" data-log>visible: {{ visible }}</p>
  </div>
</template>
