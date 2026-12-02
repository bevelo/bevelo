<!--
  The Svelte port of components/tooltip/react/controlled.tsx (tooltip-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tooltip } from "@bevelo/svelte";

  let open = $state(false);
  let trigger: HTMLButtonElement | undefined;

  function anchor(): Element | undefined {
    return trigger;
  }
</script>

<div class="row">
  <button
    bind:this={trigger}
    type="button"
    aria-describedby="tooltip-controlled"
    onpointerenter={() => (open = true)}
    onpointerleave={() => (open = false)}
    onfocus={() => (open = true)}
    onblur={() => (open = false)}
  >
    Autosave
  </button>
  <Tooltip
    id="tooltip-controlled"
    label="Autosave keeps a copy every 30 seconds"
    bind:open
    {anchor}
  />
  <div class="row">
    <button type="button" onclick={() => (open = true)}>Open from the host</button>
    <button type="button" onclick={() => (open = false)}>Close from the host</button>
    <p class="muted" data-log>open: {String(open)}</p>
  </div>
</div>
