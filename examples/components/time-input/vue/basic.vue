<!--
  The Vue version of components/time-input/react/basic.tsx (time-input-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { TimeInput } from "@bevelo/vue";

  interface Time {
    hour: number;
    minute: number;
  }

  const log = ref("no change yet");

  function format(value: Time | undefined): string {
    if (value === undefined) {
      return "nothing";
    }
    return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
  }

  function changed(value: Time | undefined): void {
    log.value = format(value);
  }
</script>

<template>
  <div class="stack">
    <TimeInput
      label="Starts at"
      :default-value="{ hour: 9, minute: 30 }"
      @change="changed"
    />
    <p data-log>reported: {{ log }}</p>
  </div>
</template>
