<script lang="ts">
  import Sortable from "../src/sortable.svelte";
  import type { SortableItem } from "@bevelo/core";

  let {
    items,
    itemClassName,
  }: {
    items: readonly SortableItem[];
    itemClassName?: string | ((item: SortableItem) => string | undefined);
  } = $props();
</script>

<Sortable {items} {itemClassName} handleOnly={true} reducedMotion={true}>
  {#snippet item(row, state, helpers)}
    <span {...helpers.handleProps} class="grip">grip</span>
    <span>{row.label}:{String(row["detail"])}:{state.index}</span>
  {/snippet}
</Sortable>
