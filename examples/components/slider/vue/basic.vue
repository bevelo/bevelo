<!--
  The Vue version of components/slider/react/basic.tsx (slider-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Slider } from "@bevelo/vue";

  const value = ref(30);
</script>

<template>
  <div class="stack">
    <Slider label="Volume" v-model="value" :step="5" />
    <p data-log>value: {{ value }}</p>
  </div>
</template>
