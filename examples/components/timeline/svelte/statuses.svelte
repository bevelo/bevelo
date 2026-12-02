<!--
  The Svelte port of components/timeline/react/statuses.tsx (timeline-statuses): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Timeline } from "@bevelo/svelte";
  import type { TimelineItem } from "@bevelo/core";

  const items: readonly TimelineItem[] = [
    { id: "done", title: "Read the file", description: "18,204 rows parsed.", status: "complete" },
    { id: "running", title: "Writing contacts", description: "11,900 of 18,204 written.", status: "active" },
    { id: "queued", title: "Writing companies", description: "Waits for contacts to finish.", status: "pending" },
    { id: "failed", title: "Deduplicate", description: "Stopped: 214 rows share one email.", status: "error" },
  ];
</script>

<Timeline label="Import run" {items} />
