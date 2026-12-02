<!--
  The Svelte port of components/color-picker/react/basic.tsx (color-picker-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { ColorPicker } from "@bevelo/svelte";

  let color = $state("#3b82f6");

  function changed(value: string): void {
    color = value;
  }
</script>

<div class="stack">
  <ColorPicker label="Accent colour" defaultValue="#3b82f6" onChange={changed} />
  <p class="muted" data-log>reported: {color}</p>
</div>
