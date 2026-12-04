<script lang="ts">
  import type { Dnd } from "@bevelo/dnd/dom";
  import { useDragItem } from "../../../../../packages/svelte/src/dnd.svelte.ts";

  let { dnd, id }: { dnd: Dnd<"move">; id: string } = $props();

  // svelte-ignore state_referenced_locally
  const item = useDragItem(dnd, () => id);
</script>

<li {@attach item.attach} data-key={id} class="e2e-row">
  <span {@attach item.handle} {...item.attrs} data-handle="" class="e2e-handle" aria-label={"Move " + id}>⠿</span>
  <span>{id}</span>
</li>
