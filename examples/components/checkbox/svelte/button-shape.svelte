<!--
  The Svelte port of components/checkbox/react/button-shape.tsx (checkbox-button-shape): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Checkbox } from "@bevelo/svelte";

  let pinned = $state(false);
</script>

<div class="stack">
  <Checkbox renderAsButton label="Pin to top" checked={pinned} onChange={(next) => (pinned = next)} />
  <Checkbox renderAsButton label="Unavailable pin" disabled />
  <p class="muted" data-log>pinned: {String(pinned)}</p>
</div>
