<script lang="ts">
  // The Svelte adapter for `Waterfall` on the headless path: the primitive owns
  // the placement machine; the channel probe measures the container; Svelte
  // owns the items. Item content is the host's own composition.
  import { waterfallPrimitive } from "@ui-kit/core";
  import { createWaterfallChannel } from "@ui-kit/dom";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte";

  const NO_ITEMS: readonly never[] = [];

  let {
    items = NO_ITEMS, columns = 2, gap = 8, height = 0, label = "",
    scheduler = undefined,
    onvisiblechange = undefined, onVisibleChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(waterfallPrimitive, () => ({
    items, columns, gap, height, label, scheduler,
    onVisibleChange: onVisibleChange ?? onvisiblechange,
  } as never));

  const api = handle.api as {
    attach(channel: unknown): void;
    placements(): readonly { id: string }[];
  };

  let containerNode = $state<HTMLElement | null>(null);
  const channel = createWaterfallChannel(() => containerNode);

  $effect(() => {
    api.attach(channel);
  });

  onDestroy(() => {
    api.attach(null);
  });

  const root = $derived(handle.part("root"));
  const spacer = $derived(handle.part("spacer"));
  const placements = $derived.by(() => {
    handle.revision;
    return api.placements();
  });
</script>

{#if root}
  <svelte:element this={root.tag} bind:this={containerNode} {...partProps(root, rest)}>
    {#each placements as placement, position (placement.id)}
      {@const item = handle.part("item", { index: position })}
      {#if item}<svelte:element this={item.tag} {...partProps(item)}></svelte:element>{/if}
    {/each}
    {#if spacer}<svelte:element this={spacer.tag} {...partProps(spacer)}></svelte:element>{/if}
  </svelte:element>
{/if}
