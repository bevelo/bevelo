<!--
  The Svelte port of components/tooltip/react/basic.tsx (tooltip-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tooltip } from "@bevelo/svelte";

  let trigger: HTMLButtonElement;
  let open = $state(false);

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="stack">
  <div class="row">
    <button
      bind:this={trigger}
      type="button"
      aria-describedby="tooltip-save"
      onpointerenter={() => (open = true)}
      onpointerleave={() => (open = false)}
      onfocus={() => (open = true)}
      onblur={() => (open = false)}
    >
      Save
    </button>
  </div>
  <Tooltip
    id="tooltip-save"
    label="Saves your changes to this document"
    {open}
    anchor={() => trigger}
    onOpenChange={changed}
  />
  <p class="muted">Hover or focus Save, then press Escape while it is open.</p>
</div>
