<!--
  The Vue version of components/autocomplete/react/recent.tsx (autocomplete-recent): the same
  props and visible behaviour, using @bevelo/vue: `emptyItems` is the list while
  the field is blank.
-->
<script setup lang="ts">
  import { Autocomplete } from "@bevelo/vue";

  const recent = ["react hooks", "tailwind grid", "web components", "vue v-model"];
  const topics = [...recent, "react server components", "tailwind colors", "vue router"];
  const recentSearches = [{ type: "group" as const, label: "Recent searches", items: recent }];
</script>

<template>
  <Autocomplete label="Search docs" :items="topics" :empty-items="recentSearches" empty-text="No topics found.">
    <template #option="row">
      <template v-for="(segment, index) in row.segments" :key="index">
        <mark v-if="segment.match">{{ segment.text }}</mark>
        <template v-else>{{ segment.text }}</template>
      </template>
    </template>
  </Autocomplete>
</template>
