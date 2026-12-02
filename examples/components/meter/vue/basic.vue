<!--
  The Vue version of components/meter/react/basic.tsx (meter-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Meter } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Meter :value="62" label="Disk used" value-text="62 percent" />
    <p class="muted">62 of 100</p>
  </div>
</template>
