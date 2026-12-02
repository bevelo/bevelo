<!--
  The Svelte port of components/hover-card/react/placement.tsx (hover-card-placement): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { HoverCard } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  let trigger = $state<HTMLButtonElement | undefined>(undefined);
  let open = $state(false);
  const preview: Child[] = [
    { tag: "strong", children: ["Prefers top"] },
    { tag: "p", children: ['placement="top"'] },
    { tag: "p", children: ["It flips to the bottom when there is not enough room above."] },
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
    <button
      bind:this={trigger}
      type="button"
      onpointerenter={() => (open = true)}
      onpointerleave={() => (open = false)}
    >
      Placed above
    </button>
  </div>
  <HoverCard {open} anchor={anchor} placement="top" label="Placed above" children={preview} onOpenChange={changed} />
</div>
