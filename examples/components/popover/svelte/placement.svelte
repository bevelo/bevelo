<!--
  The Svelte port of components/popover/react/placement.tsx (popover-placement): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Popover } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  let open = $state(false);
  let trigger: HTMLButtonElement | undefined;

  const body: Child[] = [
    { tag: "p", children: ["Asked for top with a 16px gap; near the top of the page it flips."] },
  ];

  function anchor(): Element | undefined {
    return trigger;
  }

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="stack">
  <div class="row">
    <button bind:this={trigger} type="button" onclick={() => (open = true)}>Open upwards</button>
  </div>
  <Popover
    {open}
    placement="top"
    offset={16}
    label="Above the trigger"
    {anchor}
    children={body}
    onOpenChange={changed}
  />
</div>
