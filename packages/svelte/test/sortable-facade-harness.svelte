<script lang="ts">
  import Sortable from "../src/sortable.svelte";
  import type { SortableItem } from "@bevelo/core";

  let { items, tag, itemTag }: { items: readonly SortableItem[]; tag?: string | undefined; itemTag?: string | undefined } = $props();
</script>

<Sortable {items} {tag} {itemTag} handleOnly={true} reducedMotion={true}>
  {#snippet item(row, state, helpers)}
    <span {...helpers.handleProps} class="grip">grip</span>
    <span>{row.label}:{String(row["detail"])}:{state.index}</span>
  {/snippet}
</Sortable>
