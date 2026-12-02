<!--
  The Svelte port of components/toggle/react/controlled.tsx (toggle-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toggle } from "@bevelo/svelte";

  let pressed = $state(false);

  function changed(next: boolean): void {
    pressed = next;
  }
</script>

<div class="stack">
  <Toggle label="Show outlines" {pressed} onChange={changed} />
  <p data-log>host state: pressed={String(pressed)}</p>
  <button type="button" onclick={() => (pressed = !pressed)}>Change it from the host</button>
</div>
