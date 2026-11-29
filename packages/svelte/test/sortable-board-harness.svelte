<script lang="ts">
  import StrictSortableBoard from "../src/sortable-board-strict.svelte";

  let { handleOnly = false, ...hostProps }: Record<string, unknown> & { handleOnly?: boolean } = $props();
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
