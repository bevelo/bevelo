<!--
  The Vue version of components/trigger-menu/react/basic.tsx (trigger-menu-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { TriggerMenu } from "@bevelo/vue";
  import type { MenuItem } from "@bevelo/core";

  const items: MenuItem[] = [
    { id: "new", label: "New file", shortcut: "mod+N" },
    { id: "open", label: "Open...", shortcut: "mod+O" },
    { id: "save", label: "Save", shortcut: "mod+S" },
    { id: "separator-1", label: "", kind: "separator" },
    { id: "delete", label: "Delete", disabled: true },
  ];
  const chosen = ref("nothing chosen");

  function selected(id: string): void {
    chosen.value = id;
  }
</script>

<template>
  <div class="stack">
    <TriggerMenu trigger-label="File actions" :items="items" @select="selected" />
    <p class="muted" data-log>chosen: {{ chosen }}</p>
  </div>
</template>
