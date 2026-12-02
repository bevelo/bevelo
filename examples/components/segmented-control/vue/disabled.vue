<!--
  The Vue version of components/segmented-control/react/disabled.tsx (segmented-control-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { SegmentedControl } from "@bevelo/vue";

  const all = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
    { value: "month", label: "Month" },
  ];
  const partial = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week (unavailable)", disabled: true },
    { value: "month", label: "Month" },
  ];
</script>

<template>
  <div class="stack">
    <SegmentedControl
      label="Disabled control"
      disabled
      default-value="week"
      :items="all"
    />
    <SegmentedControl
      label="Partially available"
      default-value="day"
      :items="partial"
    />
  </div>
</template>
