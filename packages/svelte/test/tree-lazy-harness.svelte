<script lang="ts">
  import type { TreeItem } from "@bevelo/core";
  import Tree from "../src/tree.svelte";

  let { calls, settle }: { calls: string[]; settle: Map<string, { resolve: () => void; reject: (error: Error) => void }> } = $props();
  let loaded = $state<TreeItem[]>([]);
  const items = $derived<TreeItem[]>([
    { id: "users", label: "users", branch: true, children: loaded },
    { id: "archive", label: "archive", branch: true },
  ]);
</script>

<Tree
  label="Database"
  {items}
  loadChildren={(id) => {
    calls.push(id);
    return new Promise<void>((resolve, reject) => {
      settle.set(id, {
        resolve: () => {
          loaded = [{ id: "u1", label: "user_1" }];
          resolve();
        },
        reject,
      });
    });
  }}
>
  {#snippet indicator(row)}{row.loading ? "…" : row.failed ? "!" : ">"}{/snippet}
</Tree>
