<!--
  The Svelte port of components/segmented-control/react/controlled.tsx (segmented-control-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button, SegmentedControl } from "@bevelo/svelte";
  import type { SegmentedItem } from "@bevelo/core";

  let value = $state("day");

  const items: readonly SegmentedItem[] = [
    { value: "hour", label: "Hour" },
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
  ];

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <SegmentedControl label="Granularity" {value} {items} onChange={changed} />
  <div class="row">
    <Button label="Reset to day" onClick={() => (value = "day")} />
    <span class="muted">value: {value}</span>
  </div>
</div>
