<script lang="ts">
  import type { Dnd } from "@bevelo/dnd/dom";
  import { useDragItem } from "@bevelo/svelte/dnd";

  let { dnd, id, depth }: { dnd: Dnd<"move">; id: string; depth: number } = $props();

  // svelte-ignore state_referenced_locally
  const item = useDragItem(dnd, () => id);
</script>

<li {@attach item.attach} {...item.attrs} data-key={id} data-depth={depth} class="e2e-row">{id}</li>
