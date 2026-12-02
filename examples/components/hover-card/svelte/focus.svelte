<!--
  The Svelte port of components/hover-card/react/focus.tsx (hover-card-focus): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { HoverCard } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  let trigger = $state<HTMLButtonElement | undefined>(undefined);
  let open = $state(false);
  let log = $state("not shown yet");
  const preview: Child[] = [
    { tag: "strong", children: ["Preview by focus"] },
    { tag: "p", children: ["No focus is moved"] },
    { tag: "p", children: ["Tab away and the card goes with it."] },
  ];

  function anchor(): Element | undefined {
    return trigger;
  }

  function changed(next: boolean): void {
    open = next;
    log = next ? "opened" : "closed";
  }
</script>

<div class="stack">
  <div class="row">
    <button
      bind:this={trigger}
      type="button"
      onpointerenter={() => (open = true)}
      onpointerleave={() => (open = false)}
      onfocus={() => (open = true)}
      onblur={() => (open = false)}
    >
      Keyboard-reachable trigger
    </button>
  </div>
  <HoverCard
    {open}
    anchor={anchor}
    openDelay={0}
    closeDelay={0}
    label="Preview"
    children={preview}
    onOpenChange={changed}
  />
  <p class="muted" data-log>{log}</p>
</div>
