<!--
  The Svelte port of components/number-input/react/basic.tsx (number-input-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { NumberInput } from "@bevelo/svelte";

  let value = $state<number | undefined>(3);

  function changed(next: number | undefined): void {
    value = next;
  }

  function show(current: number | undefined): string {
    return current === undefined ? "nothing" : String(current);
  }
</script>

<div class="stack">
  <NumberInput label="Seats" defaultValue={3} min={1} max={8} onChange={changed} />
  <p data-log class="muted">reported: {show(value)}</p>
</div>
