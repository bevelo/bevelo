<script lang="ts">
  import type { Dnd } from "@bevelo/dnd/dom";
  import { useDragItem } from "../src/dnd.svelte.js";

  let { dnd, id }: { dnd: Dnd<"move">; id: string } = $props();

  // svelte-ignore state_referenced_locally
  const item = useDragItem(dnd, () => id);
</script>

<li {@attach item.attach} {...item.attrs} data-dragging={item.dragging || undefined}>{id}</li>
