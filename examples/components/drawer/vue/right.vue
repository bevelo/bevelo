<!--
  The Vue version of components/drawer/react/right.tsx (drawer-right): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Drawer } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const open = ref(false);
  const log = ref("nothing has happened yet");

  const body: Child[] = [
    {
      tag: "p",
      children: ["The width comes from size, so this panel is 320px wide on any screen."],
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: { click: () => (open.value = false) },
      children: ["Close drawer"],
    },
  ];

  function changed(next: boolean, reason: string): void {
    open.value = next;
    log.value = "onOpenChange(" + next + ", " + reason + ")";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="open = true">Open right drawer</button>
    </div>
    <Drawer
      :open="open"
      side="right"
      :size="320"
      label="Filters"
      description="Narrow the list without leaving it."
      :children="body"
      @open-change="changed"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
