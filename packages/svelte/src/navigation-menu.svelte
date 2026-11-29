<script lang="ts">
  // The Svelte adapter for `NavigationMenu` on the headless path: the primitive
  // owns the open machine and the hover delays; the navigation surface owns
  // the viewport geometry; Svelte owns the items. A closed panel stays
  // mounted: the trigger's aria-controls still names it.
  import { navigationMenuPrimitive, resolvePlacement, createNavigationSurface } from "@ui-kit/core";
  import type { Child } from "@ui-kit/core";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte";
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

  const handle = usePrimitive(navigationMenuPrimitive, () => ({
    items, orientation, label, openId, hoverDelay, schedule, id,
    onOpenChange: onOpenChange ?? onopenchange,
  } as never));

  const api = handle.api as { visibleOpenId(): string | undefined };

  const surface = createNavigationSurface(api as never, () => (handle.instance.get() as Record<string, unknown>) as never);

  let navNode = $state<HTMLElement | null>(null);
  let viewportNode = $state<HTMLElement | null>(null);
  let indicatorNode = $state<HTMLElement | null>(null);

  function surfaceButton(node: HTMLElement, id: string): { update(next: string): void; destroy(): void } {
    let current = id;
    surface.button(current, node);
    return {
      update(next: string) {
        surface.button(current, null);
        current = next;
        surface.button(current, node);
      },
      destroy() {
        surface.button(current, null);
      },
    };
  }

  function surfacePanel(node: HTMLElement, id: string): { update(next: string): void; destroy(): void } {
    let current = id;
    surface.panel(current, node);
    return {
      update(next: string) {
        surface.panel(current, null);
        current = next;
        surface.panel(current, node);
      },
      destroy() {
        surface.panel(current, null);
      },
    };
  }

  $effect(() => {
    handle.revision;
    surface.syncFocus();
    surface.sync(
      { nav: navNode, viewport: viewportNode, indicator: indicatorNode },
      {
        placement: resolved.placement,
        offset: resolved.offset ?? 8,
        alignOffset,
        padding: resolved.padding,
        boundary: resolved.boundary,
        arrow: arrow as never,
      } as never,
    );
  });

  onDestroy(() => {
    (surface as { dispose?(): void }).dispose?.();
  });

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
  <svelte:element this={root.tag} bind:this={navNode} {...partProps(root, rest)}>
    {#if list}
      <svelte:element this={list.tag} {...partProps(list)}>
        {#each itemList as item, index ("item:" + item.id)}
          {@const itemPart = handle.part("item", { index })}
          {@const trigger = handle.part("trigger", { index })}
          {#if itemPart}
            <svelte:element this={itemPart.tag} {...partProps(itemPart)}>
              {#if trigger}<svelte:element this={trigger.tag} use:surfaceButton={item.id} {...partProps(trigger)}>{item.label}</svelte:element>{/if}
            </svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
    {#if indicator}<svelte:element this={indicator.tag} bind:this={indicatorNode} {...partProps(indicator)}></svelte:element>{/if}
    {#if viewport}
      <svelte:element this={viewport.tag} bind:this={viewportNode} {...partProps(viewport)}>
        {#each itemList as item, index ("panel:" + item.id)}
          {@const panel = handle.part("panel", { index })}
          {#if panel}
            <svelte:element this={panel.tag} use:surfacePanel={item.id} {...partProps(panel)}>{#if item.id === open && item.content !== undefined}{#each item.content as child}<Describe node={child} />{/each}{/if}</svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
