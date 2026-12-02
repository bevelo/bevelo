<!--
  The Svelte port of components/hover-card/react/controlled.tsx (hover-card-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { HoverCard } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  let trigger = $state<HTMLButtonElement | undefined>(undefined);
  let open = $state(false);
  const preview: Child[] = [
    { tag: "strong", children: ["Grace Hopper"] },
    { tag: "p", children: ["Rear admiral, compiler pioneer"] },
    { tag: "p", children: ["Popularised the term debugging after a moth in a relay."] },
  ];

  function anchor(): Element | undefined {
    return trigger;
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
      Grace Hopper
    </button>
  </div>
  <HoverCard bind:open anchor={anchor} label="Grace Hopper" children={preview} />
  <p class="muted" data-log>{open ? "open (host owns the value)" : "closed (host owns the value)"}</p>
</div>
