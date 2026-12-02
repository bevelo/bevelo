<!--
  The Vue version of components/number-input/react/basic.tsx (number-input-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { NumberInput } from "@bevelo/vue";

  const value = ref<number | undefined>(3);

  function changed(next: number | undefined): void {
    value.value = next;
  }

  function show(current: number | undefined): string {
    return current === undefined ? "nothing" : String(current);
  }
</script>

<template>
  <div class="stack">
    <NumberInput
      label="Seats"
      :default-value="3"
      :min="1"
      :max="8"
      @change="changed"
    />
    <p data-log class="muted">reported: {{ show(value) }}</p>
  </div>
</template>
