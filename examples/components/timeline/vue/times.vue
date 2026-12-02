<!--
  The Vue version of components/timeline/react/times.tsx (timeline-times): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Timeline } from "@bevelo/vue";
  import type { TimelineItem } from "@bevelo/core";

  const items: TimelineItem[] = [
    { id: "date", title: "Workspace created", time: "2024-03-01", status: "complete" },
    { id: "datetime", title: "First deploy", time: "2024-03-02T09:30:00Z", status: "complete" },
    { id: "daytime", title: "Cache warmed", time: "09:30", status: "complete" },
    { id: "relative", title: "Last edit", time: "yesterday", status: "active" },
  ];
</script>

<template>
  <Timeline label="Activity log" :items="items" />
</template>
