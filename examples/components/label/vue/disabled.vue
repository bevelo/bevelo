<!--
  The Vue version of components/label/react/disabled.tsx (label-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Input, Label } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Label label="Account number" for="label-disabled-account" disabled />
    <Input id="label-disabled-account" default-value="GB29 NWBK 6016 1331" disabled />
  </div>
</template>
