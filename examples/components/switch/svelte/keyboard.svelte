<!--
  The Svelte port of components/switch/react/keyboard.tsx (switch-keyboard): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Switch } from "@bevelo/svelte";

  let log = $state("nothing toggled yet");

  function changed(checked: boolean): void {
    log = "changed to " + (checked ? "on" : "off");
  }
</script>

<div class="stack">
  <Switch label="Night shift" onChange={changed} />
  <p data-log>{log}</p>
  <p class="muted">Focus it, then press Space: the log changes. Press Enter: nothing is reported.</p>
</div>
