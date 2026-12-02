<!--
  The Vue version of components/toolbar/react/vertical.tsx (toolbar-vertical): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Toolbar } from "@bevelo/vue";
  import type { ToolbarItem } from "@bevelo/core";

  const items: ToolbarItem[] = [
    { value: "undo", label: "Undo" },
    { value: "redo", label: "Redo", disabled: true },
  ];
  const log = ref("nothing activated");

  function changed(value: string): void {
    log.value = value;
  }
</script>

<template>
  <div class="stack">
    <Toolbar label="History" orientation="vertical" :items="items" @action="changed" />
    <p class="muted" data-log>last action: {{ log }}</p>
  </div>
</template>
