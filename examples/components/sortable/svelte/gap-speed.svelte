<!--
  The Svelte port of components/sortable/react/gap-speed.tsx (sortable-gap-speed): the same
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
  let instant = $state(false);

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
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (instant = !instant)}>
      {instant ? "Animate the gaps" : "Make the gaps instant"}
    </button>
    <span class="muted">{instant ? "animateGaps: false" : "gapDurationMs: 400"}</span>
  </div>
  <Sortable
    label="Rows with configurable gaps"
    items={rows}
    animateGaps={!instant}
    gapDurationMs={400}
    onReorder={reordered}
  />
</div>
