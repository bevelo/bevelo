<!--
  The Svelte port of components/sortable/react/distance.tsx (sortable-distance): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Sortable } from "@bevelo/svelte";
  import type { SortableItem } from "@bevelo/core";

  const initial: readonly SortableItem[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Review the tokens" },
    { id: "motion", label: "Tune the motion" },
    { id: "release", label: "Cut the release" },
  ];
  let rows = $state<readonly SortableItem[]>(initial);
  let log = $state("no drag yet");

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
    log = "dragged: " + ids.join(" → ");
  }
</script>

<div class="stack">
  <Sortable
    label="Links"
    items={rows}
    activationDistance={24}
    onReorder={reordered}
  />
  <p data-log>{log}</p>
</div>
