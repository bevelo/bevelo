<script lang="ts">
  import { autoscroll } from "@bevelo/dnd/dom";
  import { useDnd, useDropZone } from "../../../../../packages/svelte/src/dnd.svelte.ts";
  import { applyList, label, LIST, listText } from "../shared";
  import Row from "./Row.svelte";

  const plugins = [autoscroll()] as const;
  let items = $state.raw<readonly string[]>(LIST);
  const dnd = useDnd(() => ({ plugins, label, onDrop: (result) => (items = applyList(items, result)) }));
  const zone = useDropZone(dnd, () => ({ id: "list", items }));
</script>

<ul {@attach zone.attach} data-zone="list" class="e2e-zone e2e-scroll">
  {#each items as id (id)}
    <Row {dnd} {id} />
  {/each}
</ul>
<output data-state-text="">{listText(items)}</output>
