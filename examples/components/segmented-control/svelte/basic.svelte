<!--
  The Svelte port of components/segmented-control/react/basic.tsx (segmented-control-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Field, SegmentedControl } from "@bevelo/svelte";

  const views = [
    { value: "list", label: "List" },
    { value: "grid", label: "Grid" },
    { value: "board", label: "Board" },
  ];
</script>

<Field label="View">
  <SegmentedControl defaultValue="list" items={views} indicator />
</Field>
