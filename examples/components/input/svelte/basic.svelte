<!--
  The Svelte port of components/input/react/basic.tsx (input-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Input } from "@bevelo/svelte";

  let log = $state("nothing typed yet");

  function changed(value: string): void {
    log = value === "" ? "empty" : '"' + value + '"';
  }

  function entered(value: string): void {
    log = "submitted " + value;
  }
</script>

<div class="stack">
  <Input
    label="Search"
    type="search"
    placeholder="Type and press Enter"
    autocomplete="off"
    onChange={changed}
    onEnter={entered}
  />
  <p class="muted" data-log>{log}</p>
</div>
