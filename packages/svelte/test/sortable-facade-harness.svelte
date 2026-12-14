<script lang="ts">
  import Sortable from "../src/sortable.svelte";
  import type { SortableItem } from "@bevelo/core";

  let { items }: { items: readonly SortableItem[] } = $props();
</script>

<Sortable {items} handleOnly={true} reducedMotion={true}>
  {#snippet item(row, state, helpers)}
    <span {...helpers.handleProps} class="grip">grip</span>
    <span>{row.label}:{String(row["detail"])}:{state.index}</span>
  {/snippet}
</Sortable>
