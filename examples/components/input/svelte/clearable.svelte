<!--
  The Svelte port of components/input/react/clearable.tsx (input-clearable): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Input } from "@bevelo/svelte";

  let log = $state("nothing cleared yet");

  function changed(value: string): void {
    log = value === "" ? "empty" : '"' + value + '"';
  }

  function cleared(): void {
    log = "cleared";
  }
</script>

<div class="stack">
  <Input
    label="Nickname"
    defaultValue="ada"
    clearable
    onChange={changed}
    onClear={cleared}
  />
  <p class="muted" data-log>{log}</p>
</div>
