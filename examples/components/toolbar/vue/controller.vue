<!--
  The Vue version of components/toolbar/react/controller.tsx: a button and
  Alt+F10 in the notes move focus into the toolbar through its exposed api.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Toolbar } from "@bevelo/vue";
  import type { ToolbarApi } from "@bevelo/vue";
  import type { ToolbarItem } from "@bevelo/core";

  const items: ToolbarItem[] = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "link", label: "Insert link" },
  ];
  const toolbar = ref<{ api: ToolbarApi } | null>(null);
  const log = ref("nothing activated");

  function focusToolbar(): void {
    toolbar.value?.api.focus();
  }

  function shortcut(event: KeyboardEvent): void {
    if (event.altKey && event.key === "F10") {
      event.preventDefault();
      focusToolbar();
    }
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="focusToolbar">Focus Toolbar</button>
    </div>
    <Toolbar ref="toolbar" label="Notes formatting" :items="items" @click="(value: string) => (log = value)" />
    <textarea aria-label="Notes" placeholder="Type, then press Alt+F10" @keydown="shortcut"></textarea>
    <p class="muted" data-log>last action: {{ log }}</p>
  </div>
</template>
