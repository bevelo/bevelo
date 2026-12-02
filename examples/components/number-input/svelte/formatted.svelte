<!--
  The Svelte port of components/number-input/react/formatted.tsx (number-input-formatted): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { NumberInput } from "@bevelo/svelte";

  let value = $state<number | undefined>(12.5);
  let log = $state("reported: 12.5");

  function format(amount: number): string {
    return "GBP " + amount.toFixed(2);
  }

  function parse(text: string): number | undefined {
    const cleaned = text.replace(/[^0-9.-]/g, "");
    const parsed = Number(cleaned);
    return cleaned === "" || !Number.isFinite(parsed) ? undefined : parsed;
  }

  function changed(next: number | undefined): void {
    value = next;
    log = "reported: " + (next === undefined ? "no value" : String(next));
  }
</script>

<div class="stack">
  <NumberInput
    label="Price"
    {value}
    step={0.25}
    min={0}
    {format}
    {parse}
    onChange={changed}
  />
  <p data-log class="muted">{log}</p>
</div>
