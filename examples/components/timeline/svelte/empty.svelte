<!--
  The Svelte port of components/timeline/react/empty.tsx (timeline-empty): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Timeline } from "@bevelo/svelte";
  import type { TimelineItem } from "@bevelo/core";

  const items: readonly TimelineItem[] = [];
</script>

<div class="stack">
  <Timeline label="Deployment history" {items} />
  <p class="muted">No deployments yet. Nothing is rendered for the list itself.</p>
</div>
