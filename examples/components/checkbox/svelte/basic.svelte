<!--
  The Svelte port of components/checkbox/react/basic.tsx (checkbox-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Checkbox } from "@bevelo/svelte";

  let last = $state("checked");

  function changed(checked: boolean): void {
    last = checked ? "checked" : "unchecked";
  }
</script>

<div class="stack">
  <Checkbox label="Email me a weekly summary" defaultChecked onChange={changed} />
  <p class="muted" data-log>Last reported: {last}</p>
</div>
