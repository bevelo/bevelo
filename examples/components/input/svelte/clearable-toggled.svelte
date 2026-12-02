<!--
  The Svelte port of components/input/react/clearable-toggled.tsx (input-clearable-toggled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Input } from "@bevelo/svelte";

  let clearable = $state(false);
  let log = $state("nothing cleared yet");

  function changed(value: string): void {
    log = value === "" ? "empty" : '"' + value + '"';
  }

  function cleared(): void {
    log = "cleared by button or Escape";
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (clearable = !clearable)}>
      clearable: {clearable ? "on" : "off"}
    </button>
  </div>
  <Input
    label="Nickname"
    defaultValue="ada"
    clearable={clearable}
    onChange={changed}
    onClear={cleared}
  />
  <p class="muted" data-log>{log}</p>
</div>
