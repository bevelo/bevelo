<!--
  The Vue port of components/meter/react/render.tsx (meter-render): the same
  composed parts, with a scoped slot in place of React's render function.
-->
<script setup lang="ts">
  import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "@bevelo/vue";

  const used = 91;
</script>

<template>
  <Meter :value="used" label="Disk" show-label>
    <MeterLabel>Disk</MeterLabel>
    <MeterValue v-slot="state">{{ `${state.text} used` }}</MeterValue>
    <MeterTrack>
      <MeterIndicator :data-variant="used >= 90 ? 'destructive' : undefined" />
    </MeterTrack>
  </Meter>
</template>
