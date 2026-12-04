<script lang="ts">
  import { boardZones, clonePreview, operations, selection } from "@bevelo/dnd/dom";
  import { useDnd } from "../../../../../packages/svelte/src/dnd.svelte.ts";
  import { altCopies, applyBoard, BOARD, boardText, label, type Columns } from "../shared";
  import Column from "./Column.svelte";

  let columns = $state.raw<Columns>(BOARD);
  let selected = $state.raw<ReadonlySet<string>>(new Set());
  const plugins = [boardZones(), operations<"move" | "copy">(["move", "copy"]), selection(() => selected)] as const;
  const dnd = useDnd(() => ({
    plugins,
    label,
    preview: clonePreview,
    policy: altCopies,
    onDrop: (result) => {
      columns = applyBoard(columns, result);
      selected = new Set();
    },
  }));
  const toggle = (id: string): void => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    selected = next;
  };
</script>

{#each Object.entries(columns) as [id, cards] (id)}
  <Column {dnd} {id} {cards} {selected} {toggle} />
{/each}
<output data-state-text="">{boardText(columns)}</output>
