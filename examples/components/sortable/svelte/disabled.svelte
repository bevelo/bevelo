<!--
  The Svelte port of components/sortable/react/disabled.tsx (sortable-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Sortable } from "@bevelo/svelte";
  import type { SortableItem } from "@bevelo/core";

  const rows: readonly SortableItem[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Review the tokens" },
    { id: "motion", label: "Tune the motion" },
    { id: "release", label: "Cut the release" },
  ];
</script>

<Sortable label="Locked order" items={rows} disabled />
