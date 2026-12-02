<!--
  The Svelte port of components/switch/react/controlled.tsx (switch-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Switch } from "@bevelo/svelte";

  let checked = $state(false);

  function changed(next: boolean): void {
    checked = next;
  }
</script>

<div class="stack">
  <Switch label="Send anonymous usage data" checked={checked} onChange={changed} />
  <p data-log>host state: checked={String(checked)}</p>
  <button type="button" onclick={() => (checked = true)}>Turn on from the host</button>
</div>
