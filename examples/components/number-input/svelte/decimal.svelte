<!--
  The Svelte port of components/number-input/react/decimal.tsx (number-input-decimal): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { NumberInput } from "@bevelo/svelte";

  let value = $state<number | null>(0.5);
  let log = $state("reported: 0.5");

  function changed(next: number | null): void {
    value = next;
    log = "reported: " + (next === null ? "no value" : String(next));
  }
</script>

<div class="stack">
  <NumberInput
    label="Opacity"
    {value}
    step={0.1}
    min={0}
    max={1}
    onChange={changed}
  />
  <p data-log class="muted">{log}</p>
</div>
