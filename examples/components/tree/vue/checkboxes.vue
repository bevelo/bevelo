<!--
  The Vue version of components/tree/react/checkboxes.tsx (tree-checkboxes):
  the same props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Tree } from "@bevelo/vue";
  import type { TreeItem } from "@bevelo/core";

  const items: TreeItem[] = [
    {
      id: "frontend",
      label: "Frontend",
      children: [
        { id: "react", label: "React" },
        { id: "vue", label: "Vue" },
        { id: "svelte", label: "Svelte" },
      ],
    },
    {
      id: "backend",
      label: "Backend",
      children: [
        { id: "node", label: "Node" },
        {
          id: "databases",
          label: "Databases",
          children: [
            { id: "postgres", label: "Postgres" },
            { id: "sqlite", label: "SQLite" },
          ],
        },
      ],
    },
  ];
  const message = ref("");

  function checkedChange(ids: string[]): void {
    message.value = `Checked ${ids.join(", ") || "nothing"}`;
  }
</script>

<template>
  <div class="stack">
    <Tree
      label="Stack"
      :items="items"
      mode="none"
      checkboxes
      :default-checked="['react', 'postgres']"
      :default-expanded="['frontend', 'backend', 'databases']"
      @checked-change="checkedChange"
    />
    <p class="muted" data-log>{{ message }}</p>
  </div>
</template>
