<script lang="ts">
  // The Svelte adapter for `NavigationMenu` on the headless path: the primitive
  // owns the open machine and the hover delays; core's slot bindings own the
  // surface; Svelte owns the items. A closed panel stays mounted: the
  // trigger's aria-controls still names it.
  import { navigationMenuPrimitive, resolvePlacement } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const EMPTY_ITEMS: readonly never[] = [];

  let {
    items = EMPTY_ITEMS, orientation = undefined, label = undefined,
    openId = undefined, hoverDelay = undefined, schedule = undefined, id = undefined,
    placement = undefined, offset = undefined, side = undefined, align = undefined,
    sideOffset = undefined, alignOffset = undefined, collisionPadding = undefined,
    collisionBoundary = undefined, arrow = undefined,
    onopenchange = undefined, onOpenChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const resolved = $derived(
    resolvePlacement({
      placement: placement as never,
      side: side as never,
      align: align as never,
      offset: offset as number | undefined,
      sideOffset: sideOffset as number | undefined,
      alignOffset: alignOffset as number | undefined,
      collisionPadding: collisionPadding as never,
      collisionBoundary: collisionBoundary as never,
      defaultPlacement: "bottom-start",
      defaultOffset: 8,
    }),
  );

  const _uid = $props.id();
  const handle = usePrimitive(navigationMenuPrimitive, () => ({
    items, orientation, label, openId, hoverDelay, schedule, id,
    onOpenChange: onOpenChange ?? onopenchange,
    // A thunk, not the object: the kernel's payload diff exempts function
    // identities, and a fresh object would resynchronize state every pass.
    position: () => ({
      placement: resolved.placement,
      offset: resolved.offset ?? 8,
      alignOffset,
      padding: resolved.padding,
      boundary: resolved.boundary,
      arrow,
    }),
  } as never), _uid);

  const api = handle.api as { visibleOpenId(): string | undefined };

  const root = $derived(handle.part("root"));
  const list = $derived(handle.part("list"));
  const indicator = $derived(handle.part("indicator"));
  const viewport = $derived(handle.part("viewport"));
  const itemList = $derived(items as readonly { id: string; label: string; content?: readonly Child[] }[]);
  const open = $derived.by(() => {
    handle.revision;
    return api.visibleOpenId();
  });
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#if list}
      <svelte:element this={list.tag} {...partProps(list)}>
        {#each itemList as item, index ("item:" + item.id)}
          {@const itemPart = handle.part("item", { index })}
          {@const trigger = handle.part("trigger", { index })}
          {#if itemPart}
            <svelte:element this={itemPart.tag} {...partProps(itemPart)}>
              {#if trigger}<svelte:element this={trigger.tag} use:bindPartAction={{ handle: handle as never, name: "trigger", address: { index }, revision: handle.revision }} {...partProps(trigger)}>{item.label}</svelte:element>{/if}
            </svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
    {#if indicator}<svelte:element this={indicator.tag} use:bindPartAction={{ handle: handle as never, name: "indicator", revision: handle.revision }} {...partProps(indicator)}></svelte:element>{/if}
    {#if viewport}
      <svelte:element this={viewport.tag} use:bindPartAction={{ handle: handle as never, name: "viewport", revision: handle.revision }} {...partProps(viewport)}>
        {#each itemList as item, index ("panel:" + item.id)}
          {@const panel = handle.part("panel", { index })}
          {#if panel}
            <svelte:element this={panel.tag} use:bindPartAction={{ handle: handle as never, name: "panel", address: { index }, revision: handle.revision }} {...partProps(panel)}>{#if item.id === open && item.content !== undefined}{#each item.content as child}<Describe node={child} />{/each}{/if}</svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
