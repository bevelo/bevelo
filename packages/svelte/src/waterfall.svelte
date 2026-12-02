<script lang="ts">
  // The Svelte adapter for `Waterfall` on the headless path: the primitive owns
  // the placement machine; the channel probe measures the container; Svelte
  // owns the items. Item content is the host's own composition.
  import { waterfallPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, bindPartAction } from "./headless.svelte.js";

  const NO_ITEMS: readonly never[] = [];

  let {
    items = NO_ITEMS, columns = 2, gap = 8, height = 0, label = "",
    scheduler = undefined,
    onvisiblechange = undefined, onVisibleChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(waterfallPrimitive, () => ({
    items, columns, gap, height, label, scheduler,
    onVisibleChange: onVisibleChange ?? onvisiblechange,
  } as never), _uid);

  const api = handle.api as {
    placements(): readonly { id: string }[];
  };

  const root = $derived(handle.part("root"));
  const spacer = $derived(handle.part("spacer"));
  const placements = $derived.by(() => {
    handle.revision;
    return api.placements();
  });
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#each placements as placement, position (placement.id)}
      {@const item = handle.part("item", { index: position })}
      {#if item}<svelte:element this={item.tag} {...partProps(item)}></svelte:element>{/if}
    {/each}
    {#if spacer}<svelte:element this={spacer.tag} {...partProps(spacer)}></svelte:element>{/if}
  </svelte:element>
{/if}
