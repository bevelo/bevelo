<!--
  The Svelte port of components/segmented-control/react/basic.tsx (segmented-control-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { SegmentedControl } from "@bevelo/svelte";

  const items = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
    { value: "month", label: "Month" },
  ];
  let log = $state("week");

  function changed(next: string): void {
    log = next;
  }
</script>

<div class="stack">
  <SegmentedControl label="Range" defaultValue="week" {items} onChange={changed} />
  <p data-log>selected: {log}</p>
</div>
