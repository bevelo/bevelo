<script lang="ts">
  // The Svelte adapter for `ContextMenu` on the headless path: composes
  // `contextMenuPrimitive` (point and anchor) with `Menu` (panel).
  import { contextMenuPrimitive } from "@bevelo/core/primitives/context-menu";
  import type { PrimitiveContextMenuApi } from "@bevelo/core/primitives/context-menu";
  import type { PrimitiveMenuApi, PrimitiveMenuOpenReason } from "@bevelo/core/primitives/menu";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Menu from "./menu.svelte";

  let {
    x = undefined,
    y = undefined,
    items = undefined,
    label = undefined,
    placement = undefined,
    open = undefined,
    defaultOpen = undefined,
    onOpenChange = undefined,
    onopenchange = undefined,
    onSelect = undefined,
    onselect = undefined,
    closeOnSelect = undefined,
    hoverDelay = undefined,
    schedule = undefined,
    controller = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    contextMenuPrimitive as never,
    () => {
      const options: Record<string, unknown> = {};
      if (x !== undefined) options["x"] = x;
      if (y !== undefined) options["y"] = y;
      if (items !== undefined) options["items"] = items;
      if (label !== undefined) options["label"] = label;
      if (placement !== undefined) options["placement"] = placement;
      if (open !== undefined) options["open"] = open;
      if (defaultOpen !== undefined) options["defaultOpen"] = defaultOpen;
      if (closeOnSelect !== undefined) options["closeOnSelect"] = closeOnSelect;
      if (hoverDelay !== undefined) options["hoverDelay"] = hoverDelay;
      if (schedule !== undefined) options["schedule"] = schedule;
      return options;
    },
    _uid,
  );
  const api = handle.api as PrimitiveContextMenuApi;

  let anchorEl: HTMLElement | undefined = $state(undefined);
  const menuController: { api?: PrimitiveMenuApi } = {};

  $effect(() => {
    return api.attach({
      open: (reason?: PrimitiveMenuOpenReason) => {
        menuController.api?.open(reason);
      },
      close: () => {
        menuController.api?.close();
      },
      isOpen: () => menuController.api?.isOpen() ?? false,
    });
  });

  $effect(() => {
    if (x !== undefined || y !== undefined) {
      api.setPoint((x as number | undefined) ?? 0, (y as number | undefined) ?? 0);
    }
  });

  $effect(() => {
    const controllerBridge = controller as { api?: PrimitiveContextMenuApi } | undefined;
    if (controllerBridge === undefined) return;
    controllerBridge.api = api;
    return () => {
      delete controllerBridge.api;
    };
  });

  function anchor(): Element | undefined {
    handle.revision;
    return anchorEl;
  }

  function handleOpenChange(next: boolean): void {
    api.setOpen(next);
    const handler = (onOpenChange ?? onopenchange) as ((value: boolean) => void) | undefined;
    handler?.(next);
  }

  const root = $derived(handle.part("root"));
  const anchorPart = $derived(handle.part("anchor"));
  const hostPart = $derived(handle.part("host"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if anchorPart}<svelte:element this={anchorPart.tag} bind:this={anchorEl} {...partProps(anchorPart)}></svelte:element>{/if}
    {#if hostPart}<svelte:element this={hostPart.tag} {...partProps(hostPart)}></svelte:element>{/if}
    <Menu
      controller={menuController}
      {anchor}
      {items}
      {label}
      {placement}
      {open}
      {defaultOpen}
      onSelect={onSelect ?? onselect}
      {closeOnSelect}
      {hoverDelay}
      {schedule}
      onOpenChange={handleOpenChange}
    />
  </svelte:element>
{/if}
