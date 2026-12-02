<!--
  The Svelte port of components/hover-card/react/basic.tsx (hover-card-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { HoverCard } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const preview: Child[] = [
    { tag: "strong", children: ["Ada Lovelace"] },
    { tag: "p", children: ["Mathematician"] },
    { tag: "p", children: ["Wrote the first published algorithm intended for a machine."] },
  ];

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
      onpointerenter={() => (open = true)}
      onpointerleave={() => (open = false)}
    >
      Ada Lovelace
    </button>
  </div>
  <HoverCard
    {open}
    anchor={() => trigger}
    label="Ada Lovelace"
    children={preview}
    onOpenChange={changed}
  />
</div>
