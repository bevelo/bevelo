<!--
  The Vue version of components/date-input/react/basic.tsx (date-input-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { DateInput } from "@bevelo/vue";

  interface Day {
    year: number;
    month: number;
    day: number;
  }

  const last = ref("2026-03-18");

  function iso(date: Day | undefined): string {
    if (date === undefined) {
      return "nothing selected";
    }
    const month = String(date.month).padStart(2, "0");
    const day = String(date.day).padStart(2, "0");
    return date.year + "-" + month + "-" + day;
  }

  function changed(date: Day | undefined): void {
    last.value = iso(date);
  }
</script>

<template>
  <div class="stack">
    <DateInput
      label="Start date"
      :default-value="{ year: 2026, month: 3, day: 18 }"
      @change="changed"
    />
    <p class="muted" data-log>reported: {{ last }}</p>
  </div>
</template>
