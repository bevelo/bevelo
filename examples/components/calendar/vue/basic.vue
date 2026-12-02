<!--
  The Vue version of components/calendar/react/basic.tsx (calendar-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Calendar } from "@bevelo/vue";

  interface Day {
    year: number;
    month: number;
    day: number;
  }

  const selected = ref<Day>({ year: 2024, month: 2, day: 14 });

  function iso(date: Day | undefined): string {
    if (date === undefined) {
      return "nothing selected";
    }
    const month = String(date.month).padStart(2, "0");
    const day = String(date.day).padStart(2, "0");
    return date.year + "-" + month + "-" + day;
  }

  function chosen(date: Day): void {
    selected.value = date;
  }
</script>

<template>
  <div class="stack">
    <Calendar
      :month="{ year: 2024, month: 2, day: 1 }"
      :today="{ year: 2024, month: 2, day: 14 }"
      :selected="selected"
      @select="chosen"
    />
    <p data-log>selected: {{ iso(selected) }}</p>
  </div>
</template>
