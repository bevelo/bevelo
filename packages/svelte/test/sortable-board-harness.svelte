<script lang="ts">
  import type { ComponentProps } from "svelte";
  import StrictSortableBoard from "../src/sortable-board-strict.svelte";

  let { handleOnly = false, ...hostProps }: Omit<ComponentProps<typeof StrictSortableBoard>, "children"> = $props();
</script>

<StrictSortableBoard {...hostProps} handleOnly={handleOnly}>
  <section data-container-id="left">
    <div data-id="a">Card a</div>
    <div data-id="b">
      {#if handleOnly}
        <span data-part="handle">Grip</span>
      {/if}
      Card b
    </div>
  </section>
  <section data-container-id="right">
    <div data-id="c">Card c</div>
  </section>
</StrictSortableBoard>
