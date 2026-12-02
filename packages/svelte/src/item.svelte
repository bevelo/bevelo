<script lang="ts">
  // The Svelte adapter for `Item` on the headless path: renders flat list rows
  // and swipeable action rows backed by `itemPrimitive` and `createSwipeActions`.
  import { isDescriptionList } from "@bevelo/core";
  import type { Child, SwipeSide } from "@bevelo/core";
  import { itemPrimitive } from "@bevelo/core/primitives/item";
  import type { PrimitiveItemState } from "@bevelo/core/primitives/item";
  import { createSwipeActions } from "@bevelo/core/interactions";
  import type { Snippet } from "svelte";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    title = undefined,
    description = undefined,
    meta = undefined,
    leading = undefined,
    trailing = undefined,
    children = undefined,
    size = undefined,
    variant = undefined,
    selected = undefined,
    disabled = undefined,
    actionsStart = undefined,
    actionsEnd = undefined,
    onFullSwipe = undefined,
    onfullswipe = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    itemPrimitive as never,
    () => {
      const options: Record<string, unknown> = {
        title: (title as string | undefined) ?? "",
        description: (description as string | undefined) ?? "",
        meta: (meta as string | undefined) ?? "",
        size: (size as string | undefined) ?? "md",
        variant: (variant as string | undefined) ?? "default",
        selected: selected === true,
        disabled: disabled === true,
      };
      if (leading !== undefined) options["leading"] = leading;
      if (trailing !== undefined) options["trailing"] = trailing;
      if (actionsStart !== undefined) options["actionsStart"] = actionsStart;
      if (actionsEnd !== undefined) options["actionsEnd"] = actionsEnd;
      return options;
    },
    _uid,
  );

  const hasActions = $derived((handle.state as PrimitiveItemState).hasActions === true);

  const swipe = createSwipeActions({
    onFullSwipe: (key: string, side: SwipeSide, event: Event) => {
      const handler = (onFullSwipe ?? onfullswipe) as
        | ((k: string, s: SwipeSide, ev: Event) => boolean)
        | undefined;
      return handler?.(key, side, event) ?? false;
    },
    disabled: () => disabled === true,
  });
  onDestroy(() => {
    swipe.dispose();
  });

  let rowNode: HTMLElement | undefined = $state(undefined);
  $effect(() => {
    if (!hasActions || rowNode === undefined) return;
    return swipe.bind(rowNode);
  });

  const descriptions = $derived(isDescriptionList(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);

  const leadingSnippet = $derived(typeof leading === "function" ? (leading as Snippet) : undefined);
  const leadingList = $derived(isDescriptionList(leading) ? (leading as readonly Child[]) : undefined);
  const trailingSnippet = $derived(typeof trailing === "function" ? (trailing as Snippet) : undefined);
  const trailingList = $derived(isDescriptionList(trailing) ? (trailing as readonly Child[]) : undefined);
  const actionsStartSnippet = $derived(typeof actionsStart === "function" ? (actionsStart as Snippet) : undefined);
  const actionsStartList = $derived(isDescriptionList(actionsStart) ? (actionsStart as readonly Child[]) : undefined);
  const actionsEndSnippet = $derived(typeof actionsEnd === "function" ? (actionsEnd as Snippet) : undefined);
  const actionsEndList = $derived(isDescriptionList(actionsEnd) ? (actionsEnd as readonly Child[]) : undefined);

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

{#snippet rowRegions()}
  {#if leadingPart}
    <svelte:element this={leadingPart.tag} {...partProps(leadingPart)}>
      {#if leadingSnippet}{@render leadingSnippet()}{:else if leadingList}{#each leadingList as child}<Describe node={child} />{/each}{:else if leading !== undefined}{leading}{/if}
    </svelte:element>
  {/if}
  {#if contentPart}
    <svelte:element this={contentPart.tag} {...partProps(contentPart)}>
      <div data-slot="content">{#if snippet}{@render snippet()}{/if}</div>
      {#if titlePart}<svelte:element this={titlePart.tag} {...partProps(titlePart)}>{title ?? ""}</svelte:element>{/if}
      {#if descriptionPart}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{description ?? ""}</svelte:element>{/if}
      {#if descriptions}{#each descriptions as child}<Describe node={child} />{/each}{/if}
    </svelte:element>
  {/if}
  {#if trailingPart}
    <svelte:element this={trailingPart.tag} {...partProps(trailingPart)}>
      {#if metaPart}<svelte:element this={metaPart.tag} {...partProps(metaPart)}>{meta ?? ""}</svelte:element>{/if}
      {#if trailingSnippet}{@render trailingSnippet()}{:else if trailingList}{#each trailingList as child}<Describe node={child} />{/each}{:else if trailing !== undefined}{trailing}{/if}
    </svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} bind:this={rowNode} {...partProps(root, rest)}>
    {#if hasActions && swipeRowPart}
      <svelte:element this={swipeRowPart.tag} {...partProps(swipeRowPart)}>
        {#if trayStartPart}
          <svelte:element this={trayStartPart.tag} {...partProps(trayStartPart)}>
            {#if actionsStartSnippet}{@render actionsStartSnippet()}{:else if actionsStartList}{#each actionsStartList as child}<Describe node={child} />{/each}{:else if actionsStart !== undefined}{actionsStart}{/if}
          </svelte:element>
        {/if}
        {#if swipeContentPart}
          <svelte:element this={swipeContentPart.tag} {...partProps(swipeContentPart)}>
            {@render rowRegions()}
          </svelte:element>
        {/if}
        {#if trayEndPart}
          <svelte:element this={trayEndPart.tag} {...partProps(trayEndPart)}>
            {#if actionsEndSnippet}{@render actionsEndSnippet()}{:else if actionsEndList}{#each actionsEndList as child}<Describe node={child} />{/each}{:else if actionsEnd !== undefined}{actionsEnd}{/if}
          </svelte:element>
        {/if}
      </svelte:element>
    {:else}
      {@render rowRegions()}
    {/if}
  </svelte:element>
{/if}
