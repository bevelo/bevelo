<!--
  The Vue version of components/radio/react/basic.tsx (radio-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Field, Radio } from "@bevelo/vue";

  const speeds = [
    { value: "standard", label: "Standard" },
    { value: "express", label: "Express" },
    { value: "overnight", label: "Overnight" },
  ];
</script>

<template>
  <Field label="Shipping speed">
    <Radio default-value="standard" :items="speeds" />
  </Field>
</template>
