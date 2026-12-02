<!--
  The Svelte port of components/slider/react/step.tsx (slider-step): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Slider } from "@bevelo/svelte";

  let value = $state(0.4);

  function changed(next: number): void {
    value = next;
  }
</script>

<div class="stack">
  <Slider label="Completion" min={0} max={1} step={0.1} value={value} onChange={changed} />
  <p data-log>value: {value.toFixed(1)}</p>
</div>
