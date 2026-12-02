<script module lang="ts">
  import type { Snippet } from "svelte";
  import { resolvePlacement } from "@bevelo/core";
  import type { NavigationMenuItem, PrimitiveNavigationMenuOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One section, as the `item` and `panel` snippets receive it. */
  export interface NavigationMenuItemState {
    readonly item: NavigationMenuItem;
    readonly open: boolean;
  }

  /** Props for `NavigationMenu`. `openId` (the open section, `undefined` when closed) is bindable. */
  export interface NavigationMenuProps
    extends PrimitiveProps<
      PrimitiveNavigationMenuOptions,
      Omit<Parameters<typeof resolvePlacement>[0], "defaultPlacement" | "defaultOffset" | "padding" | "boundary"> & {
        /** Probe returning the arrow element inside the viewport. */
        arrow?: (() => unknown) | undefined;
        /** Renders a trigger's content; the item's label when left out. */
        item?: Snippet<[NavigationMenuItemState]> | undefined;
        /** Renders the open panel's content; the item's `content` list when left out. */
        panel?: Snippet<[NavigationMenuItemState]> | undefined;
      },
      HTMLElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `NavigationMenu` on the headless path: the primitive
  // owns the open machine and the hover delays; core's slot bindings own the
  // surface; Svelte owns the items. A closed panel stays mounted: the
  // trigger's aria-controls still names it.
  import { navigationMenuPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const EMPTY_ITEMS: readonly NavigationMenuItem[] = [];

  let {
    openId = $bindable(), item: itemContent, panel: panelContent,
    placement, side, align, offset, sideOffset, alignOffset,
    collisionPadding, collisionBoundary, arrow, ...rest
  }: NavigationMenuProps = $props();

  const split = $derived(splitOptions(navigationMenuPrimitive, rest));
  const resolved = $derived(
    resolvePlacement({
      placement,
      side,
      align,
      offset,
      sideOffset,
      alignOffset,
      collisionPadding,
      collisionBoundary,
      defaultPlacement: "bottom-start",
      defaultOffset: 8,
    }),
  );

  // Once the open section has been controlled, the primitive keeps it
  // controlled; a closed binding reaches it as an id that names no section.
  let controlled = false;
  const _uid = $props.id();
  const handle = usePrimitive(navigationMenuPrimitive, () => {
    const report = split.options.onOpenChange;
    if (openId !== undefined) controlled = true;
    return {
      ...split.options,
      openId: openId ?? (controlled ? "" : undefined),
      onOpenChange: (next, details) => {
        report?.(next, details);
        if (!details.canceled) openId = next;
      },
      // A thunk, not the object: the kernel's payload diff exempts function
      // identities, and a fresh object would resynchronize state every pass.
      position:
        split.options.position ??
        (() => ({
          placement: resolved.placement,
          offset: resolved.offset ?? 8,
          alignOffset,
          padding: resolved.padding,
          boundary: resolved.boundary,
          arrow,
        })),
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const list = $derived(handle.part("list"));
  const indicator = $derived(handle.part("indicator"));
  const viewport = $derived(handle.part("viewport"));
  const itemList = $derived(split.options.items ?? EMPTY_ITEMS);
  const open = $derived.by(() => {
    handle.revision;
    return handle.api.visibleOpenId();
  });
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if list}
      <svelte:element this={list.tag} {...partProps(list)}>
        {#each itemList as item, index ("item:" + item.id)}
          {@const itemPart = handle.part("item", { index })}
          {@const trigger = handle.part("trigger", { index })}
          {#if itemPart}
            <svelte:element this={itemPart.tag} {...partProps(itemPart)}>
              {#if trigger}<svelte:element this={trigger.tag} use:bindPartAction={{ handle, name: "trigger", address: { index }, revision: handle.revision }} {...partProps(trigger)}>{#if itemContent}{@render itemContent({ item, open: item.id === open })}{:else}{item.label}{/if}</svelte:element>{/if}
            </svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
    {#if indicator}<svelte:element this={indicator.tag} use:bindPartAction={{ handle, name: "indicator", revision: handle.revision }} {...partProps(indicator)}></svelte:element>{/if}
    {#if viewport}
      <svelte:element this={viewport.tag} use:bindPartAction={{ handle, name: "viewport", revision: handle.revision }} {...partProps(viewport)}>
        {#each itemList as item, index ("panel:" + item.id)}
          {@const panel = handle.part("panel", { index })}
          {#if panel}
            <svelte:element this={panel.tag} use:bindPartAction={{ handle, name: "panel", address: { index }, revision: handle.revision }} {...partProps(panel)}>{#if item.id === open}{#if panelContent}{@render panelContent({ item, open: true })}{:else if item.content !== undefined}{#each item.content as child}<Describe node={child} />{/each}{/if}{/if}</svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
