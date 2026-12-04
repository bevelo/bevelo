<script lang="ts">
  import StrictSortableBoard from "../../../../../packages/svelte/src/sortable-board-strict.svelte";
  import { BOARD_COMPONENT, type BoardColumns } from "../shared";

  let columns = $state.raw<BoardColumns>(BOARD_COMPONENT);
</script>

<StrictSortableBoard containers={columns} label="Svelte board" class="board" settleDurationMs={120} onBoardChange={(next: BoardColumns) => (columns = next)}>
  {#each columns as column (column.id)}
    <section data-container-id={column.id} class="board-column" aria-label={column.id}>
      {#each column.items as id (id)}
        <div data-id={id} class="board-card">{id}</div>
      {/each}
    </section>
  {/each}
</StrictSortableBoard>
