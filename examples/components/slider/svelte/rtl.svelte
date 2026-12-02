<!--
  The Svelte port of components/slider/react/rtl.tsx (slider-rtl): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Slider } from "@bevelo/svelte";

  let value = $state(30);

  function changed(next: number): void {
    value = next;
  }
</script>

<div dir="rtl" class="stack">
  <Slider label="Volume" value={value} step={10} onChange={changed} />
  <p data-log>value: {value}</p>
</div>
