<script lang="ts">
  import type { FrameLoop } from "@bevelo/runtime";
  import { applyBoardDrop } from "@bevelo/dnd/apply";
  import { boardZones } from "@bevelo/dnd/dom";
  import type { DndPlugins } from "@bevelo/dnd/dom";
  import type { DropPolicy, DropResult, Operation } from "@bevelo/dnd/state";
  import { useDnd } from "../src/dnd.svelte.js";
  import DndColumn from "./dnd-column.svelte";

  let {
    columns: initial,
    plugins = [boardZones()],
    policy,
    frame,
    onDrop,
  }: {
    columns: Record<string, string[]>;
    plugins?: DndPlugins;
    policy?: DropPolicy<Operation>;
    frame: FrameLoop;
    onDrop?: (result: DropResult) => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let columns = $state(structuredClone(initial));

  const dnd = useDnd(() => ({
    plugins,
    ...(policy === undefined ? {} : { policy }),
    frame,
    onDrop(result: DropResult) {
      onDrop?.(result);
      columns = applyBoardDrop(columns, result, { key: (id: string) => id, copy: (id: string) => id + "-copy" });
    },
  }));
</script>

{#each Object.entries(columns) as [id, items], column (id)}
  <DndColumn {dnd} {id} {items} left={column * 200} />
{/each}
