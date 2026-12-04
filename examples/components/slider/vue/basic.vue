<!--
  The Vue version of components/slider/react/basic.tsx (slider-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Field, Slider } from "@bevelo/vue";
</script>

<template>
  <Field label="Volume">
    <Slider :default-value="75" />
  </Field>
</template>
