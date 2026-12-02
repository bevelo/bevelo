<!--
  The Vue version of components/tree-grid/react/basic.tsx (tree-grid-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { TreeGrid } from "@bevelo/vue";
  import type { TreeGridColumn, TreeItem } from "@bevelo/core";

  const sizes = new Map<string, string>([
    ["src", "—"],
    ["components", "—"],
    ["button.ts", "7.4 kB"],
    ["table.ts", "21.8 kB"],
    ["tree-grid.ts", "15.2 kB"],
    ["index.ts", "2.1 kB"],
    ["docs", "—"],
    ["guide.md", "9.6 kB"],
    ["package.json", "1.3 kB"],
  ]);
  const project: TreeItem[] = [
    {
      id: "src",
      label: "src",
      children: [
        {
          id: "components",
          label: "components",
          children: [
            { id: "button.ts", label: "button.ts" },
            { id: "table.ts", label: "table.ts" },
            { id: "tree-grid.ts", label: "tree-grid.ts" },
          ],
        },
        { id: "index.ts", label: "index.ts" },
      ],
    },
    { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
    { id: "package.json", label: "package.json" },
  ];
  const columns: TreeGridColumn[] = [
    { id: "name", header: "Name" },
    {
      id: "size",
      header: "Size",
      kind: "number",
      align: "right",
      width: 90,
      cell: (item) => sizes.get(item.id) ?? "",
    },
  ];
  const selected = ref<readonly string[]>(["index.ts"]);

  function changed(ids: string[]): void {
    selected.value = ids;
  }
</script>

<template>
  <div class="stack">
    <TreeGrid
      label="Project files"
      :columns="columns"
      :items="project"
      :default-expanded="['src', 'components']"
      selection="single"
      :selected="selected"
      @selection-change="changed"
    />
    <p class="muted" data-log>
      selected: {{ selected.length === 0 ? "none" : selected.join(", ") }}
    </p>
  </div>
</template>
