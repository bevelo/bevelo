<!--
  The Vue version of components/progress/react/indeterminate.tsx (progress-indeterminate): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Progress } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Progress label="Waiting for the server" :show-value="true" />
    <p class="muted">
      aria-valuenow and the data-value/data-percent hooks are absent, and the element
      carries data-indeterminate.
    </p>
  </div>
</template>
