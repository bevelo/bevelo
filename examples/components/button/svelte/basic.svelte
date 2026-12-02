<!--
  The Svelte port of components/button/react/basic.tsx (button-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button } from "@bevelo/svelte";

  let log = $state("nothing pressed yet");

  function pressed(_event: unknown, details: { source: string }): void {
    log = "pressed via " + details.source;
  }
</script>

<div class="stack">
  <div class="row">
    <Button label="Save" onClick={pressed} />
  </div>
  <p data-log>{log}</p>
</div>
