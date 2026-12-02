<!--
  The Vue version of components/toolbar/react/icons.tsx (toolbar-icons): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Toolbar } from "@bevelo/vue";
  import type { ToolbarItem } from "@bevelo/core";

  const items: ToolbarItem[] = [
    {
      value: "undo",
      label: "Undo",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["↶"] }],
    },
    {
      value: "redo",
      label: "Redo",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["↷"] }],
    },
    {
      value: "zoom-in",
      label: "Zoom in",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["+"] }],
    },
    {
      value: "zoom-out",
      label: "Zoom out",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["-"] }],
    },
  ];
  const log = ref("nothing activated");

  function changed(value: string): void {
    log.value = value;
  }
</script>

<template>
  <div class="stack">
    <Toolbar label="Zoom and history" :items="items" @action="changed" />
    <p class="muted" data-log>last action: {{ log }}</p>
  </div>
</template>
