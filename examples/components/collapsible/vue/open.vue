<!--
  The Vue version of components/collapsible/react/open.tsx (collapsible-open): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Collapsible } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const body: Child[] = [
    "1.4: keyboard table for every disclosure.",
    "1.3: ids are stable for the life of the instance.",
  ];
</script>

<template>
  <Collapsible id="release-notes" default-open label="Release notes" :children="body" />
</template>
