<!--
  The Vue version of components/radio/react/basic.tsx (radio-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Radio } from "@bevelo/vue";

  const log = ref("Standard is selected at the start");
  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];

  function changed(next: string): void {
    log.value = "last change: " + next;
  }
</script>

<template>
  <div class="stack">
    <Radio label="Plan" default-value="standard" :items="plans" @change="changed" />
    <p data-log>{{ log }}</p>
  </div>
</template>
