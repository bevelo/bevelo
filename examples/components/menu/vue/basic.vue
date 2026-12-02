<!--
  The Vue version of components/menu/react/basic.tsx (menu-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Menu } from "@bevelo/vue";
  import type { MenuItem } from "@bevelo/core";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);
  const log = ref("nothing chosen yet");
  const items: MenuItem[] = [
    { id: "rename", label: "Rename", shortcut: "F2" },
    { id: "duplicate", label: "Duplicate", shortcut: "Ctrl+D" },
    { id: "delete", label: "Delete", disabled: true },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function chosen(id: string): void {
    log.value = "chose " + id;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button ref="trigger" type="button" @click="open = !open">Actions</button>
    </div>
    <Menu
      v-model:open="open"
      label="Actions"
      :anchor="anchor"
      :items="items"
      @select="chosen"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
