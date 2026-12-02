<!--
  The Vue version of components/progress/react/basic.tsx (progress-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Progress } from "@bevelo/vue";
</script>

<template>
  <Progress :value="42" label="Uploading report" :show-value="true" />
</template>
