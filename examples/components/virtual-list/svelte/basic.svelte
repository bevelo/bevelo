<!--
  The Svelte port of components/virtual-list/react/basic.tsx (virtual-list-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { VirtualList } from "@bevelo/svelte";

  function row(index: number): string[] {
    return ["Invoice " + (index + 1)];
  }
</script>

<div class="stack">
  <VirtualList label="Invoices" count={1000} itemSize={28} height={200} renderRow={row} />
  <p class="muted" data-log>
    rendered window: measured through the instance api, which no adapter exposes
  </p>
</div>
