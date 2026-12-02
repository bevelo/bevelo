<!--
  The Vue version of components/toolbar/react/disabled.tsx (toolbar-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Toolbar } from "@bevelo/vue";
  import type { ToolbarItem } from "@bevelo/core";

  const items: ToolbarItem[] = [
    { value: "cut", label: "Cut" },
    { value: "copy", label: "Copy" },
    { value: "paste", label: "Paste" },
    { value: "paste-special", label: "Paste special", disabled: true },
    { value: "clear", label: "Clear" },
  ];
  const log = ref("nothing activated");

  function changed(value: string): void {
    log.value = value;
  }
</script>

<template>
  <div class="stack">
    <Toolbar label="Clipboard" :items="items" disabled @action="changed" />
    <p class="muted" data-log>last action: {{ log }}</p>
  </div>
</template>
