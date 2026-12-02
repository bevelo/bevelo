<!--
  The Svelte port of components/meter/react/render.tsx (meter-render): the same
  composed parts, with a snippet rendering the readout from the part state.
-->
<script lang="ts">
  import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "@bevelo/svelte";

  const used = 91;
</script>

<Meter value={used} label="Disk" showLabel>
  <MeterLabel>Disk</MeterLabel>
  <MeterValue>
    {#snippet children(state)}{`${state.text} used`}{/snippet}
  </MeterValue>
  <MeterTrack>
    <MeterIndicator data-variant={used >= 90 ? "destructive" : undefined} />
  </MeterTrack>
</Meter>
