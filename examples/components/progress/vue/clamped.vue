<!--
  The Vue version of components/progress/react/clamped.tsx (progress-clamped): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Progress } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Progress :value="140" label="Downloading update" :show-value="true" />
    <p class="muted">aria-valuenow is 100 and data-percent is 100.</p>
  </div>
</template>
