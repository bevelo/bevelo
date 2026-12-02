<!--
  The Vue version of components/time-input/react/states.tsx (time-input-states): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { TimeInput } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <TimeInput label="Disabled" disabled :default-value="{ hour: 8, minute: 0 }" />
    <TimeInput label="Read-only" read-only :default-value="{ hour: 8, minute: 0 }" />
  </div>
</template>
