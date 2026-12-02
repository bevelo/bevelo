<!--
  The Vue version of components/date-picker/react/basic.tsx (date-picker-basic): the same
  composition (field, trigger, hint, and a panel built from the calendar parts), using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import {
    CalendarDay,
    CalendarGrid,
    CalendarHeading,
    CalendarNext,
    CalendarPrevious,
    CalendarWeekday,
    CalendarWeekdays,
    CalendarWeeks,
    DatePicker,
    DatePickerContent,
    DatePickerHint,
    DatePickerInput,
    DatePickerTrigger,
  } from "@bevelo/vue";

  const last = ref("2026-10-16");

  function changed(value: string | null): void {
    last.value = value ?? "nothing selected";
  }
</script>

<template>
  <div class="stack">
    <DatePicker default-value="2026-10-16" @change="changed">
      <div data-slot="row">
        <DatePickerInput aria-label="Due date" />
        <DatePickerTrigger data-variant="ghost"><span aria-hidden="true">▦</span></DatePickerTrigger>
      </div>
      <DatePickerHint />
      <DatePickerContent>
        <div data-slot="row">
          <CalendarPrevious data-variant="ghost"><span aria-hidden="true">‹</span></CalendarPrevious>
          <CalendarHeading />
          <CalendarNext data-variant="ghost"><span aria-hidden="true">›</span></CalendarNext>
        </div>
        <CalendarGrid>
          <CalendarWeekdays v-slot="{ index }">
            <CalendarWeekday :index="index" />
          </CalendarWeekdays>
          <CalendarWeeks v-slot="cell">
            <CalendarDay :value="cell.date" />
          </CalendarWeeks>
        </CalendarGrid>
      </DatePickerContent>
    </DatePicker>
    <p class="muted" data-log>reported: {{ last }}</p>
  </div>
</template>
