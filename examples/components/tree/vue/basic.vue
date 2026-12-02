<!--
  The Vue version of components/tree/react/basic.tsx (tree-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Tree } from "@bevelo/vue";
  import type { TreeItem } from "@bevelo/core";

  const project: TreeItem[] = [
    {
      id: "src",
      label: "src",
      children: [
        { id: "components", label: "components", children: [
          { id: "button.ts", label: "button.ts" },
          { id: "tree.ts", label: "tree.ts" },
        ] },
        { id: "index.ts", label: "index.ts" },
      ],
    },
    { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
    { id: "readme.md", label: "readme.md" },
  ];
  const expanded = ["src", "components"];
  const selected = ref("readme.md");

  function changed(id: string): void {
    selected.value = id;
  }
</script>

<template>
  <div class="stack">
    <Tree
      label="Project files"
      :items="project"
      :default-expanded="expanded"
      :selected="selected"
      @select="changed"
    />
    <p class="muted" data-log>selected: {{ selected }}</p>
  </div>
</template>
