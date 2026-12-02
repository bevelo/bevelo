<!--
  The Vue version of components/segmented-control/react/controlled.tsx (segmented-control-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Button, SegmentedControl } from "@bevelo/vue";

  const value = ref("day");
  const items = [
    { value: "hour", label: "Hour" },
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
  ];

  function reset(): void {
    value.value = "day";
  }
</script>

<template>
  <div class="stack">
    <SegmentedControl
      label="Granularity"
      v-model="value"
      :items="items"
    />
    <div class="row">
      <Button label="Reset to day" @click="reset" />
      <span class="muted">value: {{ value }}</span>
    </div>
  </div>
</template>
