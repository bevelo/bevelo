<!--
  The Svelte port of components/button-group/react/spaced.tsx (button-group-spaced): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button } from "@bevelo/svelte";

  let log = $state("no page change yet");
</script>

<div class="stack">
  <div class="row">
    <div role="group" aria-label="Page actions" aria-orientation="horizontal">
      <Button label="Previous" onClick={() => (log = "previous page")} />
      <Button label="Next" onClick={() => (log = "next page")} />
      <Button label="Last" onClick={() => (log = "last page")} />
    </div>
  </div>
  <p data-log class="muted">{log}</p>
</div>
