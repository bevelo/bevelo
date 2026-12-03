<!--
  Size fixture: a sortable list on the Svelte dnd helpers, what an app ships for pointer and
  keyboard reorder. The same scope as the React list and the dnd-kit list it is compared with.
-->
<script lang="ts">
  import { applyListDrop } from "@bevelo/dnd/apply";
  import { useDnd, useDropZone } from "../src/dnd.svelte.js";
  import SortableItem from "./svelte-dnd-list-item.svelte";

  let { initial }: { initial: string[] } = $props();

  // svelte-ignore state_referenced_locally
  let items = $state.raw<string[]>([...initial]);

  const dnd = useDnd(() => ({
    operations: ["move"],
    onDrop(result) {
      items = applyListDrop(items, result, { key: (id) => id });
    },
  }));
  const zone = useDropZone(dnd, () => ({ id: "list", items }));
</script>

<ul {@attach zone.attach}>
  {#each items as id (id)}
    <SortableItem {dnd} {id} />
  {/each}
</ul>
