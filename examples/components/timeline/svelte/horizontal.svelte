<!--
  The Svelte port of components/timeline/react/horizontal.tsx (timeline-horizontal): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Timeline } from "@bevelo/svelte";
  import type { TimelineItem } from "@bevelo/core";

  const items: readonly TimelineItem[] = [
    { id: "placed", title: "Placed", time: "10:02", status: "complete" },
    { id: "packed", title: "Packed", time: "13:40", status: "complete" },
    { id: "shipped", title: "Shipped", time: "17:15", status: "active" },
    { id: "delivered", title: "Delivered", status: "pending" },
  ];
</script>

<Timeline label="Order stages" orientation="horizontal" {items} />
