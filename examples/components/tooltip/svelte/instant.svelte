<!--
  The Svelte port of components/tooltip/react/instant.tsx (tooltip-instant): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tooltip } from "@bevelo/svelte";

  let open = $state(false);
  let trigger: HTMLButtonElement | undefined;

  function anchor(): Element | undefined {
    return trigger;
  }

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="row">
  <button
    bind:this={trigger}
    type="button"
    onpointerenter={() => (open = true)}
    onpointerleave={() => (open = false)}
    onfocus={() => (open = true)}
    onblur={() => (open = false)}
  >
    Formatting help
  </button>
  <Tooltip
    label="F2 opens the formatting panel"
    placement="right"
    delayDuration={0}
    closeDelay={0}
    {open}
    {anchor}
    onOpenChange={changed}
  />
</div>
