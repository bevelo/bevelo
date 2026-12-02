<!--
  The Svelte port of components/segmented-control/react/disabled.tsx (segmented-control-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { SegmentedControl } from "@bevelo/svelte";
  import type { SegmentedItem } from "@bevelo/core";

  const all: readonly SegmentedItem[] = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
    { value: "month", label: "Month" },
  ];
  const partial: readonly SegmentedItem[] = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week (unavailable)", disabled: true },
    { value: "month", label: "Month" },
  ];
</script>

<div class="stack">
  <SegmentedControl label="Disabled control" disabled defaultValue="week" items={all} />
  <SegmentedControl label="Partially available" defaultValue="day" items={partial} />
</div>
