<!--
  The Svelte port of components/input/react/controlled.tsx (input-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Input } from "@bevelo/svelte";

  let value = $state("42");

  function changed(next: string): void {
    if (/^d*$/.test(next)) {
      value = next;
    }
  }
</script>

<div class="stack">
  <Input label="Quantity" inputMode="numeric" value={value} onChange={changed} />
  <p class="muted" data-log>value prop "{value}"</p>
</div>
