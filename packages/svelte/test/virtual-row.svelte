<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { Dnd } from "@bevelo/dnd/dom";
  import type { Operation } from "@bevelo/dnd/state";
  import type { VirtualItem } from "@bevelo/virtual";
  import { useDragItem } from "../src/dnd.svelte.js";

  let { dnd, item, measure }: { dnd: Dnd<Operation>; item: VirtualItem; measure: Attachment<Element> } = $props();

  // svelte-ignore state_referenced_locally
  const drag = useDragItem(dnd, () => item.key);
</script>

<div
  {@attach measure}
  {@attach drag.attach}
  {...drag.attrs}
  data-key={item.key}
  data-retained={String(item.retained)}
  style:position="absolute"
  style:top="{item.start}px"
>
  {item.key}
</div>
