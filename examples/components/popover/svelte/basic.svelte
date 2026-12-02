<!--
  The Svelte port of components/popover/react/basic.tsx (popover-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Popover } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const body: Child[] = [
    { tag: "p", children: ["Dispatched on Tuesday. Two of the three parcels are on the van."] },
    { tag: "a", attrs: { href: "#popover-basic" }, children: ["Track it"] },
  ];

  let trigger: HTMLButtonElement;
  let open = $state(false);
  let log = $state("nothing opened yet");

  function changed(next: boolean): void {
    open = next;
    log = next ? "open" : "closed by the user";
  }
</script>

<div class="stack">
  <div class="row">
    <button bind:this={trigger} type="button" onclick={() => (open = true)}>Show details</button>
  </div>
  <Popover
    {open}
    label="Delivery details"
    anchor={() => trigger}
    children={body}
    onOpenChange={changed}
  />
  <p data-log>panel: {log}</p>
</div>
