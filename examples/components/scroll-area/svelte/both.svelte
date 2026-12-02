<!--
  The Svelte port of components/scroll-area/react/both.tsx (scroll-area-both): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { ScrollArea } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const wideRows: Child[] = Array.from({ length: 18 }, (_, index) => ({
    tag: "p",
    children: ["row-" + String(index + 1) + "-" + "0123456789".repeat(4)],
  }));
</script>

<div style="height: 180px; width: 260px">
  <ScrollArea
    label="Code sample"
    orientation="both"
    scrollbarSize={12}
    children={wideRows}
  />
</div>
