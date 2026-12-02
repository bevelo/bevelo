<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveItemOptions, SwipeSide } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** A region's content: text, a snippet or a description list. */
  type ItemRegion = string | Snippet | readonly Child[] | undefined;

  /** Answers a full swipe on an action; `true` keeps the row open. */
  type FullSwipeHandler = (key: string, side: SwipeSide, event: Event) => boolean;

  /** Props for `Item`. */
  export interface ItemProps
    extends PrimitiveProps<
      PrimitiveItemOptions,
      {
        /** Content before the text. */
        leading?: ItemRegion;
        /** Content after the meta text. */
        trailing?: ItemRegion;
        /** The swipe tray revealed at the start edge. */
        actionsStart?: ItemRegion;
        /** The swipe tray revealed at the end edge. */
        actionsEnd?: ItemRegion;
        /** Content above the title (a snippet), or a description list after the description. */
        children?: Snippet | readonly Child[] | undefined;
        /** Called when a swipe passes the full-swipe threshold. */
        onFullSwipe?: FullSwipeHandler | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Item` on the headless path: renders flat list rows
  // and swipeable action rows backed by `itemPrimitive` and `createSwipeActions`.
  import { isDescriptionList } from "@bevelo/core";
  import { itemPrimitive } from "@bevelo/core/primitives/item";
  import type { PrimitiveItemState } from "@bevelo/core/primitives/item";
  import { createSwipeActions } from "@bevelo/core/interactions";
  import type { SwipeActions } from "@bevelo/core/interactions";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    leading,
    trailing,
    actionsStart,
    actionsEnd,
    children,
    onFullSwipe,
    ...rest
  }: ItemProps = $props();

  const split = $derived(splitOptions(itemPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(
    itemPrimitive,
    () => ({ ...split.options, leading, trailing, actionsStart, actionsEnd }),
    _uid,
  );

  const hasActions = $derived((handle.state as PrimitiveItemState).hasActions === true);

  const swipe = createSwipeActions({
    onFullSwipe: (key: string, side: SwipeSide, event: Event) =>
      onFullSwipe?.(key, side, event) ?? false,
    disabled: () => split.options.disabled === true,
  });
  onDestroy(() => {
    swipe.dispose();
  });

  /** The row's swipe api: `open`, `close`, `toggle` and `current`. */
  export function api(): SwipeActions["api"] {
    return swipe.api;
  }

  let rowNode: HTMLElement | undefined = $state(undefined);
  $effect(() => {
    if (!hasActions || rowNode === undefined) return;
    return swipe.bind(rowNode);
  });

  const descriptions = $derived(isDescriptionList(children) ? children : undefined);
  const snippet = $derived(typeof children === "function" ? children : undefined);

  const root = $derived(handle.part("root"));
  const leadingPart = $derived(handle.part("leading"));
  const contentPart = $derived(handle.part("content"));
  const titlePart = $derived(handle.part("title"));
  const descriptionPart = $derived(handle.part("description"));
  const trailingPart = $derived(handle.part("trailing"));
  const metaPart = $derived(handle.part("meta"));
  const swipeRowPart = $derived(handle.part("swipe-row"));
  const swipeContentPart = $derived(handle.part("swipe-content"));
  const trayStartPart = $derived(handle.part("swipe-actions", { scope: "start" }));
  const trayEndPart = $derived(handle.part("swipe-actions", { scope: "end" }));
</script>

{#snippet region(value: ItemRegion)}
  {#if typeof value === "function"}{@render value()}{:else if isDescriptionList(value)}{#each value as child}<Describe node={child} />{/each}{:else if value !== undefined}{value}{/if}
{/snippet}

{#snippet rowRegions()}
  {#if leadingPart}
    <svelte:element this={leadingPart.tag} {...partProps(leadingPart)}>{@render region(leading)}</svelte:element>
  {/if}
  {#if contentPart}
    <svelte:element this={contentPart.tag} {...partProps(contentPart)}>
      <div data-slot="content">{#if snippet}{@render snippet()}{/if}</div>
      {#if titlePart}<svelte:element this={titlePart.tag} {...partProps(titlePart)}>{split.options.title ?? ""}</svelte:element>{/if}
      {#if descriptionPart}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{split.options.description ?? ""}</svelte:element>{/if}
      {#if descriptions}{#each descriptions as child}<Describe node={child} />{/each}{/if}
    </svelte:element>
  {/if}
  {#if trailingPart}
    <svelte:element this={trailingPart.tag} {...partProps(trailingPart)}>
      {#if metaPart}<svelte:element this={metaPart.tag} {...partProps(metaPart)}>{split.options.meta ?? ""}</svelte:element>{/if}
      {@render region(trailing)}
    </svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} bind:this={rowNode} {...partProps(root, split.attrs)}>
    {#if hasActions && swipeRowPart}
      <svelte:element this={swipeRowPart.tag} {...partProps(swipeRowPart)}>
        {#if trayStartPart}
          <svelte:element this={trayStartPart.tag} {...partProps(trayStartPart)}>{@render region(actionsStart)}</svelte:element>
        {/if}
        {#if swipeContentPart}
          <svelte:element this={swipeContentPart.tag} {...partProps(swipeContentPart)}>
            {@render rowRegions()}
          </svelte:element>
        {/if}
        {#if trayEndPart}
          <svelte:element this={trayEndPart.tag} {...partProps(trayEndPart)}>{@render region(actionsEnd)}</svelte:element>
        {/if}
      </svelte:element>
    {:else}
      {@render rowRegions()}
    {/if}
  </svelte:element>
{/if}
