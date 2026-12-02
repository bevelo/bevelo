<!--
  The Vue version of components/accordion/react/keep-mounted.tsx (accordion-keep-mounted): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Accordion } from "@bevelo/vue";

  const items = [
    {
      value: "draft",
      label: "Draft",
      content: ["This section cannot be closed: pressing its trigger does nothing."],
    },
    {
      value: "published",
      label: "Published",
      content: ["Closed panels stay mounted while this one opens."],
    },
  ];
</script>

<template>
  <Accordion
    id="accordion-keep-mounted"
    keep-mounted
    :collapsible="false"
    :default-value="['draft']"
    :items="items"
  />
</template>
