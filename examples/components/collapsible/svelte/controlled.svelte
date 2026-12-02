<!--
  The Svelte port of components/collapsible/react/controlled.tsx (collapsible-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Collapsible } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  let open = $state(false);
  const body: Child[] = ["Region, retry policy and timeout overrides."];
</script>

<div class="stack">
  <Collapsible label="Advanced settings" bind:open children={body} />
  <p class="muted" data-log>open: {String(open)}</p>
  <button type="button" onclick={() => (open = !open)}>Toggle from the host</button>
</div>
