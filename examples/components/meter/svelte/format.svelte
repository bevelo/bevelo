<!--
  The Svelte port of components/meter/react/format.tsx (meter-format): the same
  meters and readouts, using @bevelo/svelte.
-->
<script lang="ts">
  import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "@bevelo/svelte";

  const meters: {
    label: string;
    value: number;
    max?: number;
    format?: Intl.NumberFormatOptions | ((value: number) => string);
    locale?: string;
  }[] = [
    { label: "Storage", value: 120, max: 250, format: { style: "unit", unit: "gigabyte" } },
    { label: "Budget", value: 1840, max: 2500, format: { style: "currency", currency: "USD", maximumFractionDigits: 0 } },
    { label: "Seats", value: 18, max: 25, format: (seats: number) => `${seats} of 25 seats` },
    { label: "Auslastung", value: 40, locale: "de-DE" },
  ];
</script>

<div data-slot="stack">
  {#each meters as meter (meter.label)}
    <Meter {...meter} showLabel>
      <MeterLabel>{meter.label}</MeterLabel>
      <MeterValue />
      <MeterTrack>
        <MeterIndicator />
      </MeterTrack>
    </Meter>
  {/each}
</div>
