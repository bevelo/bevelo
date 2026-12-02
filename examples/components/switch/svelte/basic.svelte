<!--
  The Svelte port of components/switch/react/basic.tsx (switch-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Switch } from "@bevelo/svelte";

  let log = $state("nothing toggled yet");

  function changed(checked: boolean): void {
    log = "checked=" + checked;
  }
</script>

<div class="stack">
  <Switch label="Wi-Fi" defaultChecked onChange={changed} />
  <p data-log>{log}</p>
</div>
