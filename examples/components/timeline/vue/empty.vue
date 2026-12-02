<!--
  The Vue version of components/timeline/react/empty.tsx (timeline-empty): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Timeline } from "@bevelo/vue";
  import type { TimelineItem } from "@bevelo/core";

  const items: TimelineItem[] = [];
</script>

<template>
  <div class="stack">
    <Timeline label="Deployment history" :items="items" />
    <p class="muted">No deployments yet. Nothing is rendered for the list itself.</p>
  </div>
</template>
