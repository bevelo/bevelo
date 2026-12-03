<!--
  Size fixture and example: a virtual list of 10,000 rows of varying height. Rows render
  through the window, report their size by `data-key`, and keep the view still when rows are
  prepended above it.
-->
<script lang="ts">
  import { useVirtualizer } from "../src/virtual.svelte.js";

  let rows = $state.raw(Array.from({ length: 10_000 }, (_, i) => ({ id: `row-${i}`, text: `Row ${i}` })));
  let scroller = $state<HTMLElement | null>(null);

  const list = useVirtualizer(() => ({
    scroller: () => scroller,
    count: rows.length,
    key: (i: number) => rows[i]!.id,
    estimate: 32,
    initialRect: { width: 320, height: 400 },
  }));

  function prepend(): void {
    const first = rows.length;
    rows = [...Array.from({ length: 20 }, (_, i) => ({ id: `new-${first + i}`, text: `New ${first + i}` })), ...rows];
  }
</script>

<button type="button" onclick={prepend}>Load earlier</button>
<div bind:this={scroller} class="viewport" style="height: 400px; overflow: auto; overflow-anchor: none">
  <div style:height="{list.total}px" style:position="relative">
    {#each list.items as item (item.key)}
      <div
        {@attach list.measure}
        data-key={item.key}
        class="row"
        style:position="absolute"
        style:inset-inline="0"
        style:transform="translateY({item.start}px)"
      >
        {rows[item.index]?.text}
      </div>
    {/each}
  </div>
</div>
