<!--
  The Vue port of components/meter/react/format.tsx (meter-format): the same
  meters and readouts, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "@bevelo/vue";

  const meters: { label: string; value: number; max?: number; format?: Intl.NumberFormatOptions | ((value: number) => string); locale?: string }[] = [
    { label: "Storage", value: 120, max: 250, format: { style: "unit", unit: "gigabyte" } },
    { label: "Budget", value: 1840, max: 2500, format: { style: "currency", currency: "USD", maximumFractionDigits: 0 } },
    { label: "Seats", value: 18, max: 25, format: (seats: number) => `${seats} of 25 seats` },
    { label: "Auslastung", value: 40, locale: "de-DE" },
  ];
</script>

<template>
  <div data-slot="stack">
    <Meter
      v-for="meter in meters"
      :key="meter.label"
      :value="meter.value"
      :max="meter.max"
      :format="meter.format"
      :locale="meter.locale"
      :label="meter.label"
      show-label
    >
      <MeterLabel>{{ meter.label }}</MeterLabel>
      <MeterValue />
      <MeterTrack>
        <MeterIndicator />
      </MeterTrack>
    </Meter>
  </div>
</template>
