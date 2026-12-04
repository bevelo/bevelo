<script lang="ts">
  import { useVirtualizer } from "../../../../../packages/svelte/src/virtual.svelte.ts";
  import { HEADER, ROW_ESTIMATE, ROWS, rowKey, rowSize } from "../shared";

  const aligns = ["start", "center", "end"] as const;
  const sticky = [0];
  let scroller = $state<HTMLElement | null>(null);
  let tall = $state(false);
  const list = useVirtualizer(() => ({
    scroller: () => scroller,
    count: ROWS + 1,
    key: rowKey,
    estimate: ROW_ESTIMATE,
    sticky,
    padding: { start: HEADER },
  }));
</script>

<div>
  {#each aligns as align (align)}
    <button type="button" data-scroll-to="5000" data-align={align} onclick={() => list.scrollToIndex(5000, { align })}>5000 {align}</button>
  {/each}
  <button type="button" data-action="grow" onclick={() => (tall = !tall)}>Grow row 2</button>
</div>
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div bind:this={scroller} data-scroller="" class="e2e-viewport" tabindex="0">
  <div class="e2e-spacer" style:height={list.total + "px"}>
    {#each list.items as row (row.key)}
      <div
        {@attach list.measure}
        data-key={row.key}
        data-index={row.index}
        data-size={rowSize(row.index)}
        data-tall={row.index === 2 && tall ? "" : undefined}
        class="e2e-vrow"
        style:top={row.sticky ? undefined : row.start + "px"}
      >
        {row.key}
      </div>
    {/each}
  </div>
</div>
