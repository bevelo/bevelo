<script lang="ts">
  import type { Dnd } from "@bevelo/dnd/dom";
  import type { Operation } from "@bevelo/dnd/state";
  import { useDropZone } from "../src/dnd.svelte.js";
  import DndRow from "./dnd-row.svelte";

  let { dnd, id, items, left }: { dnd: Dnd<Operation>; id: string; items: readonly string[]; left: number } = $props();

  // svelte-ignore state_referenced_locally
  const zone = useDropZone(dnd, () => ({ id, items }));

  // jsdom has no layout: the column sits at x = left, 100 wide and 400 tall.
  const box = (el: HTMLElement): void => {
    el.getBoundingClientRect = () => new DOMRect(left, 0, 100, 400);
  };
</script>

<ul
  {@attach box}
  {@attach zone.attach}
  data-zone={id}
  data-over={String(zone.over)}
  data-operation={zone.operation ?? ""}
  data-gap={zone.placeholder?.index ?? ""}
>
  {#each items as key (key)}
    <DndRow {dnd} {key} {left} />
  {/each}
</ul>
