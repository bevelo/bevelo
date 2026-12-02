<!--
  The Svelte port of components/tree/react/lazy.tsx (tree-lazy): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tree } from "@bevelo/svelte";
  import type { TreeItem } from "@bevelo/core";

  const top = ["users", "orders", "archive"];
  let loaded = $state<Record<string, TreeItem[]>>({});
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

  const items = $derived<TreeItem[]>(
    top.map((id) => ({ id, label: id, branch: true, children: loaded[id] ?? [] })),
  );
</script>

<Tree
  label="Database"
  {items}
  loadChildren={async (id, { signal }) => {
    const children = await fetchChildren(id, signal);
    loaded = { ...loaded, [id]: children };
  }}
>
  {#snippet indicator(row)}{row.loading ? "◌" : row.failed ? "↻" : "▸"}{/snippet}
</Tree>
