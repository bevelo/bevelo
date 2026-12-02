<!--
  The Svelte port of components/checkbox/react/controlled.tsx (checkbox-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Checkbox } from "@bevelo/svelte";

  let accepted = $state(false);

  function changed(next: boolean): void {
    accepted = next;
  }
</script>

<div class="stack">
  <Checkbox label="I accept the terms" checked={accepted} onChange={changed} />
  <p class="muted" data-log>accepted: {String(accepted)}</p>
</div>
