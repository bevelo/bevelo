<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveWaterfallOptions, WaterfallPlacement } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One placed item, as the `item` snippet receives it. */
  export interface WaterfallItemState extends WaterfallPlacement {
    /** The item's position in `items`. */
    readonly position: number;
  }

  /** Props for `Waterfall`. */
  export interface WaterfallProps
    extends PrimitiveProps<
      PrimitiveWaterfallOptions,
      {
        /** Renders an item's content from its placement; wins over `children`. */
        item?: Snippet<[WaterfallItemState]> | undefined;
        /** One description per item, in `items` order. */
        children?: readonly Child[] | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Waterfall` on the headless path: the primitive owns
  // the placement machine; the channel probe measures the container; Svelte
  // owns the items. Item content is the host's `item` snippet or its
  // `children` descriptions, one per item.
  import { waterfallPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, bindPartAction, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { item, children, ...rest }: WaterfallProps = $props();

  const split = $derived(splitOptions(waterfallPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(waterfallPrimitive, () => split.options, _uid);

  const root = $derived(handle.part("root"));
  const spacer = $derived(handle.part("spacer"));
  const placements = $derived.by(() => {
    handle.revision;
    return handle.api.placements();
  });
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#each placements as placement, position (placement.id)}
      {@const itemPart = handle.part("item", { index: position })}
      {@const content = children?.[position]}
      {#if itemPart}<svelte:element this={itemPart.tag} {...partProps(itemPart)}>{#if item}{@render item({ ...placement, position })}{:else if content !== undefined}<Describe node={content} />{/if}</svelte:element>{/if}
    {/each}
    {#if spacer}<svelte:element this={spacer.tag} {...partProps(spacer)}></svelte:element>{/if}
  </svelte:element>
{/if}
