<!--
  The Vue version of components/tree/react/lazy.tsx (tree-lazy): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { computed, ref } from "vue";
  import { Tree } from "@bevelo/vue";
  import type { TreeItem } from "@bevelo/core";

  const top = ["users", "orders", "archive"];
  const loaded = ref<Record<string, TreeItem[]>>({});
  let archiveAsked = false;

  async function fetchChildren(id: string, signal: AbortSignal): Promise<TreeItem[]> {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 800);
      signal.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)));
    });
    if (id === "archive" && !archiveAsked) {
      archiveAsked = true;
      throw new Error("Network error");
    }
    return Array.from({ length: 3 }, (_, index) => ({
      id: `${id}/${index + 1}`,
      label: `${id.slice(0, -1)}_${index + 1}.json`,
    }));
  }

  const items = computed<TreeItem[]>(() =>
    top.map((id) => ({ id, label: id, branch: true, children: loaded.value[id] ?? [] })),
  );

  async function loadChildren(id: string, details: { readonly signal: AbortSignal }): Promise<void> {
    const children = await fetchChildren(id, details.signal);
    loaded.value = { ...loaded.value, [id]: children };
  }
</script>

<template>
  <Tree label="Database" :items="items" :load-children="loadChildren">
    <template #indicator="{ loading, failed }">{{ loading ? "◌" : failed ? "↻" : "▸" }}</template>
  </Tree>
</template>
