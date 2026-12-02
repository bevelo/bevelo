<!--
  The Vue version of components/segmented-control/react/basic.tsx (segmented-control-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { SegmentedControl } from "@bevelo/vue";

  const items = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
    { value: "month", label: "Month" },
  ];
  const log = ref("week");

  function changed(next: string): void {
    log.value = next;
  }
</script>

<template>
  <div class="stack">
    <SegmentedControl
      label="Range"
      default-value="week"
      :items="items"
      @change="changed"
    />
    <p data-log>selected: {{ log }}</p>
  </div>
</template>
