<!--
  The Vue version of components/radio/react/rtl.tsx (radio-rtl): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Radio } from "@bevelo/vue";

  const value = ref("standard");
  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];
</script>

<template>
  <div dir="rtl" class="stack">
    <Radio
      label="Plan"
      orientation="horizontal"
      v-model="value"
      :items="plans"
    />
    <p data-log>selected: {{ value }}</p>
  </div>
</template>
