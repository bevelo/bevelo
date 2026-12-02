<!--
  The Svelte port of components/meter/react/out-of-range.tsx (meter-out-of-range): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Meter } from "@bevelo/svelte";
</script>

<div class="stack">
  <Meter value={150} max={100} label="Over quota" valueText="150 percent requested" />
  <p class="muted">value 150 with max 100 is announced as 100.</p>
  <Meter value={40} low={80} high={20} label="Swapped thresholds" valueText="40" />
  <p class="muted">low 80 and high 20 are ordered to low 20 and high 80.</p>
</div>
