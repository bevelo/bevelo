<script lang="ts">
  import { autoscroll, virtualZones } from "@bevelo/dnd/dom";
  import { useDnd, useDropZone } from "../../../../../packages/svelte/src/dnd.svelte.ts";
  import { useVirtualizer } from "../../../../../packages/svelte/src/virtual.svelte.ts";
  import { applyList, label, listText, VIRTUAL_KEYS, VIRTUAL_ROW } from "../shared";
  import Row from "./Row.svelte";

  const plugins = [virtualZones(), autoscroll()] as const;
  let items = $state.raw<readonly string[]>(VIRTUAL_KEYS);
  let scroller = $state<HTMLElement | null>(null);
  const list = useVirtualizer(() => ({
    scroller: () => scroller,
    count: items.length,
    key: (index: number) => items[index] ?? String(index),
    estimate: VIRTUAL_ROW,
    overscan: 4,
  }));
  const dnd = useDnd(() => ({ plugins, label, onDrop: (result) => (items = applyList(items, result)) }));
  const zone = useDropZone(dnd, () => ({ id: "column", source: list.source }));
</script>

<div bind:this={scroller} {@attach zone.attach} data-zone="column" class="e2e-viewport">
  <div class="e2e-spacer" style:height={list.total + "px"}>
    {#each list.items as row (row.key)}
      <Row {dnd} id={row.key} top={row.start} measure={list.measure} />
    {/each}
  </div>
</div>
<output data-state-text="">{listText(items.slice(0, 20))}</output>
