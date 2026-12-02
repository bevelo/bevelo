<!--
  The Svelte port of components/number-input/react/empty.tsx (number-input-empty): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { NumberInput } from "@bevelo/svelte";

  let value = $state<number | undefined>(undefined);
  let log = $state("reported: no value");

  function changed(next: number | undefined): void {
    log = "reported: " + (next === undefined ? "no value" : String(next));
  }
</script>

<div class="stack">
  <NumberInput label="Optional width" min={0} bind:value onChange={changed} />
  <p data-log class="muted">{log}</p>
</div>
