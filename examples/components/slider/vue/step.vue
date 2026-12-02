<!--
  The Vue version of components/slider/react/step.tsx (slider-step): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Slider } from "@bevelo/vue";

  const value = ref(0.4);
</script>

<template>
  <div class="stack">
    <Slider
      label="Completion"
      :min="0"
      :max="1"
      :step="0.1"
      v-model="value"
    />
    <p data-log>value: {{ value.toFixed(1) }}</p>
  </div>
</template>
