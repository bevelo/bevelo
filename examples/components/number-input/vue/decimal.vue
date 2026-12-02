<!--
  The Vue version of components/number-input/react/decimal.tsx (number-input-decimal): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { NumberInput } from "@bevelo/vue";

  const value = ref<number | undefined>(0.5);
  const log = ref("reported: 0.5");

  function changed(next: number | undefined): void {
    value.value = next;
    log.value = "reported: " + (next === undefined ? "no value" : String(next));
  }
</script>

<template>
  <div class="stack">
    <NumberInput
      label="Opacity"
      :value="value"
      :step="0.1"
      :min="0"
      :max="1"
      @change="changed"
    />
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
