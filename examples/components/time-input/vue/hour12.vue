<!--
  The Vue version of components/time-input/react/hour12.tsx (time-input-hour12): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { TimeInput } from "@bevelo/vue";
  import type { TimeValue } from "@bevelo/core";

  const log = ref("14:05");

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
      label="Reminder"
      hour12
      :minute-step="5"
      :default-value="{ hour: 14, minute: 5 }"
      @change="changed"
    />
    <p data-log>reported: {{ log }}</p>
  </div>
</template>
