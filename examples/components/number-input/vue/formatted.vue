<!--
  The Vue version of components/number-input/react/formatted.tsx (number-input-formatted): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { NumberInput } from "@bevelo/vue";

  const value = ref<number | undefined>(12.5);
  const log = ref("reported: 12.5");

  function format(amount: number): string {
    return "GBP " + amount.toFixed(2);
  }

  function parse(text: string): number | undefined {
    const cleaned = text.replace(/[^0-9.-]/g, "");
    const parsed = Number(cleaned);
    return cleaned === "" || !Number.isFinite(parsed) ? undefined : parsed;
  }

  function changed(next: number | undefined): void {
    value.value = next;
    log.value = "reported: " + (next === undefined ? "no value" : String(next));
  }
</script>

<template>
  <div class="stack">
    <NumberInput
      label="Price"
      :value="value"
      :step="0.25"
      :min="0"
      :format="format"
      :parse="parse"
      @change="changed"
    />
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
