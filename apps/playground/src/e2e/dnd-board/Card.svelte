<script lang="ts">
  import type { Dnd } from "@bevelo/dnd/dom";
  import { useDragItem } from "../../../../../packages/svelte/src/dnd.svelte.ts";

  let { dnd, id, selected, toggle }: { dnd: Dnd<"move" | "copy">; id: string; selected: boolean; toggle: (id: string) => void } = $props();

  // svelte-ignore state_referenced_locally
  const item = useDragItem(dnd, () => id);
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<li {@attach item.attach} data-key={id} data-selected={selected ? "" : undefined} class="e2e-row" onclick={() => toggle(id)}>
  <span {@attach item.handle} {...item.attrs} data-handle="" class="e2e-handle" aria-label={"Move " + id}>⠿</span>
  <span>{id}</span>
</li>
