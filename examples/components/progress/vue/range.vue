<!--
  The Vue version of components/progress/react/range.tsx (progress-range): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Progress } from "@bevelo/vue";
</script>

<template>
  <Progress
    :min="0"
    :max="10"
    :value="7"
    value-text="7 of 10 files copied"
    :show-value="true"
    label="Files copied"
  />
</template>
