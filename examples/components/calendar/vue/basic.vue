<!--
  The Vue version of components/calendar/react/basic.tsx (calendar-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Calendar } from "@bevelo/vue";

  const selected = ref<unknown>("2026-10-16");

  function chosen(next: unknown): void {
    selected.value = next;
  }
</script>

<template>
  <div class="stack">
    <Calendar default-value="2026-10-16" @change="chosen" />
    <p data-log>selected: {{ selected ?? "nothing selected" }}</p>
  </div>
</template>
