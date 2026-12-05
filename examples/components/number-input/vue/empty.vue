<!--
  The Vue version of components/number-input/react/empty.tsx (number-input-empty): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { NumberInput } from "@bevelo/vue";

  const value = ref<number | null>(null);
  const log = ref("reported: no value");

  function changed(next: number | null): void {
    value.value = next;
    log.value = "reported: " + (next === null ? "no value" : String(next));
  }
</script>

<template>
  <div class="stack">
    <NumberInput label="Optional width" :min="0" @change="changed" />
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
