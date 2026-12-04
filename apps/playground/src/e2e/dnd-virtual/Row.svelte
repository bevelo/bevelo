<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { Dnd } from "@bevelo/dnd/dom";
  import { useDragItem } from "../../../../../packages/svelte/src/dnd.svelte.ts";

  let { dnd, id, top, measure }: { dnd: Dnd<"move">; id: string; top: number; measure: Attachment<Element> } = $props();

  // svelte-ignore state_referenced_locally
  const item = useDragItem(dnd, () => id);
</script>

<div {@attach measure} {@attach item.attach} {...item.attrs} data-key={id} class="e2e-drag-row" style:top={top + "px"}>{id}</div>
