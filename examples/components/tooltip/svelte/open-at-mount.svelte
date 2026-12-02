<!--
  The Svelte port of components/tooltip/react/open-at-mount.tsx (tooltip-open-at-mount): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tooltip } from "@bevelo/svelte";

  let anchor: HTMLButtonElement | undefined;

  function anchorEl(): Element | undefined {
    return anchor;
  }
</script>

<div class="row">
  <button bind:this={anchor} type="button">Export</button>
  <Tooltip
    label="Writes a PDF next to the original file"
    placement="bottom"
    defaultOpen
    anchor={anchorEl}
  />
</div>
