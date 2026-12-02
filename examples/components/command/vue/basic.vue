<!--
  The Vue version of components/command/react/basic.tsx (command-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Command } from "@bevelo/vue";
  import type { CommandGroup } from "@bevelo/core";

  const open = ref(false);
  const last = ref("nothing run yet");
  const groups: CommandGroup[] = [
    {
      id: "file",
      label: "File",
      items: [
        { id: "new-file", label: "New file", shortcut: "mod+n" },
        { id: "save", label: "Save", shortcut: "mod+s" },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      items: [
        { id: "rename", label: "Rename", keywords: ["title", "name"] },
        { id: "delete", label: "Delete permanently", disabled: true },
      ],
    },
  ];

  function ran(id: string): void {
    last.value = id;
  }
</script>

<template>
  <div class="stack">
    <button type="button" @click="open = true">Open command palette</button>
    <p class="muted" data-log>last run: {{ last }}</p>
    <Command v-model:open="open" :groups="groups" @run="ran" />
  </div>
</template>
