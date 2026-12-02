<!--
  The Svelte port of components/scroll-area/react/fits.tsx (scroll-area-fits): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { ScrollArea } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const rows: Child[] = Array.from({ length: 2 }, (_, index) => ({
    tag: "p",
    children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
  }));
  let log = $state("at rest");

  function changed(position: { x: number; y: number }): void {
    log = "x " + position.x + ", y " + position.y;
  }
</script>

<div class="stack">
  <div style="height: 140px; width: 260px">
    <ScrollArea label="Short content" children={rows} onScroll={changed} />
  </div>
  <p data-log>{log}</p>
</div>
