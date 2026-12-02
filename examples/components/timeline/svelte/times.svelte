<!--
  The Svelte port of components/timeline/react/times.tsx (timeline-times): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Timeline } from "@bevelo/svelte";
  import type { TimelineItem } from "@bevelo/core";

  const items: readonly TimelineItem[] = [
    { id: "date", title: "Workspace created", time: "2024-03-01", status: "complete" },
    { id: "datetime", title: "First deploy", time: "2024-03-02T09:30:00Z", status: "complete" },
    { id: "daytime", title: "Cache warmed", time: "09:30", status: "complete" },
    { id: "relative", title: "Last edit", time: "yesterday", status: "active" },
  ];
</script>

<Timeline label="Activity log" {items} />
