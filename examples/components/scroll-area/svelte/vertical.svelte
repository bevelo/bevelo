<!--
  The Svelte port of components/scroll-area/react/vertical.tsx (scroll-area-vertical): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { ScrollArea } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const rows: Child[] = Array.from({ length: 24 }, (_, index) => ({
    tag: "p",
    children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
  }));
  let log = $state("no scroll yet");

  function changed(position: { x: number; y: number }): void {
    log = "scrolled to " + Math.round(position.y) + "px";
  }
</script>

<div class="stack">
  <div style="height: 180px; width: 260px">
    <ScrollArea label="Activity log" children={rows} onScroll={changed} />
  </div>
  <p data-log>{log}</p>
</div>
