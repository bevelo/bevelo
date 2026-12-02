<!--
  The Vue version of components/time-input/react/single-field.tsx (time-input-single-field): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { TimeInput } from "@bevelo/vue";
  import type { TimeValue } from "@bevelo/core";

  const log = ref("no change yet");

  function format(value: TimeValue | undefined): string {
    if (value === undefined) {
      return "no time";
    }
    return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
  }

  function changed(value: TimeValue | undefined): void {
    log.value = format(value);
  }
</script>

<template>
  <div class="stack">
    <TimeInput
      label="Doors open"
      single-field
      :minute-step="15"
      :default-value="{ hour: 9, minute: 0 }"
      @change="changed"
    />
    <p data-log>reported: {{ log }}</p>
    <p class="muted">
      Type nonsense and press Enter: the text settles back to the time already in effect.
    </p>
  </div>
</template>
