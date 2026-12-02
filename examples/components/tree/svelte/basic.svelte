<!--
  The Svelte port of components/tree/react/basic.tsx (tree-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tree } from "@bevelo/svelte";
  import type { TreeItem } from "@bevelo/core";

  const project: readonly TreeItem[] = [
    {
      id: "src",
      label: "src",
      children: [
        {
          id: "components",
          label: "components",
          children: [
            { id: "button.ts", label: "button.ts" },
            { id: "tree.ts", label: "tree.ts" },
          ],
        },
        { id: "index.ts", label: "index.ts" },
      ],
    },
    { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
    { id: "readme.md", label: "readme.md" },
  ];
  let selected = $state("readme.md");

  function changed(id: string): void {
    selected = id;
  }
</script>

<div class="stack">
  <Tree
    label="Project files"
    items={project}
    defaultExpanded={["src", "components"]}
    {selected}
    onSelect={changed}
  />
  <p class="muted" data-log>selected: {selected}</p>
</div>
