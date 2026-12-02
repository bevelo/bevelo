<!--
  The Svelte port of components/segmented-control/react/rtl.tsx (segmented-control-rtl): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { SegmentedControl } from "@bevelo/svelte";
  import type { SegmentedItem } from "@bevelo/core";

  let log = $state("small");

  const sizes: readonly SegmentedItem[] = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];

  function changed(next: string): void {
    log = next;
  }
</script>

<div dir="rtl" class="stack">
  <SegmentedControl label="Size" defaultValue="small" items={sizes} onChange={changed} />
  <p data-log>selected: {log}</p>
</div>
