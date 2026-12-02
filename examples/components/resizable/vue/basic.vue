<!--
  The Vue version of components/resizable/react/basic.tsx (resizable-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Resizable } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const panels = [
    { id: "sidebar", defaultSize: 30, min: 15 },
    { id: "main", defaultSize: 70 },
  ];
  const labels: Child[] = ["Sidebar", "Editor"];
  const log = ref("no gesture yet");

  function format(sizes: number[]): string {
    return sizes.map((size) => size + "%").join(" / ");
  }

  function changed(sizes: number[]): void {
    log.value = format(sizes);
  }
</script>

<template>
  <div>
    <Resizable
      label="Editor layout"
      :panels="panels"
      :children="labels"
      @resize="changed"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
