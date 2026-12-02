<!--
  The Svelte port of components/sortable/react/horizontal.tsx (sortable-horizontal): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Sortable } from "@bevelo/svelte";
  import type { SortableItem } from "@bevelo/core";

  const initial: readonly SortableItem[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Review the tokens" },
    { id: "motion", label: "Tune the motion" },
  ];
  let rows = $state<readonly SortableItem[]>(initial);
  let log = $state("initial order");

  function inOrder(items: readonly SortableItem[], ids: string[]): SortableItem[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const next: SortableItem[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item !== undefined) {
        next.push(item);
      }
    }
    return next;
  }

  function reordered(ids: string[]): void {
    rows = inOrder(rows, ids);
    log = ids.join(" → ");
  }
</script>

<div class="stack">
  <Sortable label="Steps" orientation="horizontal" items={rows} onReorder={reordered} />
  <p data-log>{log}</p>
</div>
