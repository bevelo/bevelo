<script lang="ts">
  import type { Dnd } from "@bevelo/dnd/dom";
  import { useDragItem } from "../src/dnd.svelte.js";

  let { dnd, id, title }: { dnd: Dnd<"move">; id: string; title: string } = $props();

  // svelte-ignore state_referenced_locally
  const item = useDragItem(dnd, () => id);
</script>

<li {@attach item.attach} class="task" data-lifted={item.dragging || undefined}>
  <span {@attach item.handle} {...item.attrs} class="grip" aria-label="Move {title}">⋮⋮</span>
  {title}
</li>
