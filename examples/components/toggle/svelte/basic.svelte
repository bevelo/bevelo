<!--
  The Svelte port of components/toggle/react/basic.tsx (toggle-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toggle } from "@bevelo/svelte";

  let log = $state("never pressed");

  function changed(pressed: boolean): void {
    log = "pressed=" + pressed;
  }
</script>

<div class="stack">
  <Toggle label="Pin to top" onChange={changed} />
  <p data-log>{log}</p>
</div>
