<script lang="ts">
  import type { PrimitiveSortableBoardContainerInput } from "@bevelo/core/primitives/sortable-board-strict";
  import StrictSortableBoard from "../src/sortable-board-strict.svelte";

  let { onBoardChange }: { onBoardChange?: (containers: readonly PrimitiveSortableBoardContainerInput[]) => void } = $props();
  let containers: readonly PrimitiveSortableBoardContainerInput[] = $state([
    { id: "todo", items: ["a", "b"] },
    { id: "done", items: [] },
  ]);
</script>

<StrictSortableBoard bind:containers label="Board" id="board" handleOnly={true} {onBoardChange}>
  {#each containers as container (container.id)}
    <ul data-container-id={container.id}>
      {#each container.items as id (id)}
        <li data-id={id}><span data-part="handle">Grip</span>Card {id}</li>
      {:else}
        <li data-empty-for={container.id}>Drop cards here</li>
      {/each}
    </ul>
  {/each}
</StrictSortableBoard>
