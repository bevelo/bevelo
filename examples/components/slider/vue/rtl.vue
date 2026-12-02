<!--
  The Vue version of components/slider/react/rtl.tsx (slider-rtl): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Slider } from "@bevelo/vue";

  const value = ref(30);
</script>

<template>
  <div dir="rtl" class="stack">
    <Slider label="Volume" v-model="value" :step="10" />
    <p data-log>value: {{ value }}</p>
  </div>
</template>
