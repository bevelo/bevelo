<!--
  The Vue version of components/segmented-control/react/rtl.tsx (segmented-control-rtl): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { SegmentedControl } from "@bevelo/vue";

  const log = ref("small");
  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];

  function changed(next: string): void {
    log.value = next;
  }
</script>

<template>
  <div dir="rtl" class="stack">
    <SegmentedControl
      label="Size"
      default-value="small"
      :items="sizes"
      @change="changed"
    />
    <p data-log>selected: {{ log }}</p>
  </div>
</template>
