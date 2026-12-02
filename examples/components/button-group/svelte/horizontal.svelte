<!--
  The Svelte port of components/button-group/react/horizontal.tsx (button-group-horizontal): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button } from "@bevelo/svelte";

  let log = $state("nothing pressed yet");

  function saved(): void {
    log = "saved a draft";
  }

  function previewed(): void {
    log = "previewed";
  }

  function published(): void {
    log = "published";
  }
</script>

<div class="stack">
  <div class="row">
    <div role="group" aria-label="Document actions" aria-orientation="horizontal" data-attached="">
      <Button label="Save draft" onClick={saved} />
      <Button label="Preview" onClick={previewed} />
      <Button label="Publish" onClick={published} />
    </div>
  </div>
  <p data-log class="muted">{log}</p>
</div>
