<!--
  The Svelte port of components/tree/react/checkboxes.tsx (tree-checkboxes):
  the same props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tree } from "@bevelo/svelte";
  import type { TreeItem } from "@bevelo/core";

  const items: readonly TreeItem[] = [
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
  let message = $state("");
</script>

<div class="stack">
  <Tree
    label="Stack"
    {items}
    mode="none"
    checkboxes
    defaultChecked={["react", "postgres"]}
    defaultExpanded={["frontend", "backend", "databases"]}
    onCheckedChange={(ids) => (message = `Checked ${ids.join(", ") || "nothing"}`)}
  />
  <p class="muted" data-log>{message}</p>
</div>
