<!--
  The Vue version of components/meter/react/thresholds.tsx (meter-thresholds): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Meter } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Meter :value="90" :low="20" :high="80" :optimum="10" label="Response time" value-text="90 ms" />
    <p class="muted">Optimum below low: 90 is in the high region, so critical.</p>
    <Meter :value="90" :low="20" :high="80" :optimum="50" label="Stock level" value-text="90 units" />
    <p class="muted">Optimum in the middle: 90 is outside the middle, so critical too.</p>
    <Meter :value="90" :low="20" :high="80" :optimum="95" label="Capacity" value-text="90 percent" />
    <p class="muted">Optimum above high: 90 is in the high region, so optimal.</p>
  </div>
</template>
