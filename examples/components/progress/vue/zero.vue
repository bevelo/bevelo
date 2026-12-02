<!--
  The Vue version of components/progress/react/zero.tsx (progress-zero): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Button, Progress } from "@bevelo/vue";

  const value = ref(0);

  function advance(): void {
    value.value = Math.min(100, value.value + 25);
  }

  function reset(): void {
    value.value = 0;
  }
</script>

<template>
  <div class="stack">
    <Progress :value="value" label="Indexing files" :show-value="true" />
    <div class="row">
      <Button label="Advance 25" @click="advance" />
      <Button label="Reset" @click="reset" />
    </div>
    <p data-log>value: {{ value }}</p>
  </div>
</template>
