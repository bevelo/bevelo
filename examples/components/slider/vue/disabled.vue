<!--
  The Vue version of components/slider/react/disabled.tsx (slider-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Slider } from "@bevelo/vue";
</script>

<template>
  <Slider label="Volume" :default-value="40" :disabled="true" />
</template>
