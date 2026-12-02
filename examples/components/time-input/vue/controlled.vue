<!--
  The Vue version of components/time-input/react/controlled.tsx (time-input-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { TimeInput } from "@bevelo/vue";
  import type { TimeValue } from "@bevelo/core";

  const value = ref<TimeValue | undefined>({ hour: 7, minute: 45 });

  function format(next: TimeValue | undefined): string {
    if (next === undefined) {
      return "no time";
    }
    return String(next.hour).padStart(2, "0") + ":" + String(next.minute).padStart(2, "0");
  }

  function set(): void {
    value.value = { hour: 16, minute: 20 };
  }
</script>

<template>
  <div class="stack">
    <TimeInput
      label="Stand-up"
      v-model="value"
      :minute-step="15"
    />
    <p data-log>host value: {{ format(value) }}</p>
    <button type="button" @click="set">Set 16:20 from the host</button>
  </div>
</template>
