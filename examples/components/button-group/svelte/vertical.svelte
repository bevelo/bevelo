<!--
  The Svelte port of components/button-group/react/vertical.tsx (button-group-vertical): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button } from "@bevelo/svelte";

  let log = $state("zoom unchanged");
</script>

<div class="stack">
  <div class="row">
    <div role="group" aria-label="Zoom" aria-orientation="vertical" data-attached>
      <Button label="Zoom in" onClick={() => (log = "zoomed in")} />
      <Button label="Zoom out" onClick={() => (log = "zoomed out")} />
      <Button label="Reset zoom" onClick={() => (log = "zoom reset")} />
    </div>
  </div>
  <p data-log class="muted">{log}</p>
</div>
