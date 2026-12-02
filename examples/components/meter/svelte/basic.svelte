<!--
  The Svelte port of components/meter/react/basic.tsx (meter-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Meter } from "@bevelo/svelte";
</script>

<div class="stack">
  <Meter value={62} label="Disk used" valueText="62 percent" />
  <p class="muted">62 of 100</p>
</div>
