<!--
  The Vue version of components/number-input/react/basic.tsx (number-input-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Field, NumberInput } from "@bevelo/vue";
</script>

<template>
  <Field label="Quantity">
    <NumberInput :default-value="1" :min="1" />
  </Field>
</template>
