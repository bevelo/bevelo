<script module lang="ts">
  // @stable — follows semver.
  import type {
    PrimitiveContextMenuApi,
    PrimitiveContextMenuOptions,
  } from "@bevelo/core/primitives/context-menu";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `ContextMenu`. `open` is bindable. */
  export interface ContextMenuProps
    extends PrimitiveProps<
      PrimitiveContextMenuOptions,
      {
        /** Receives the context menu's api (`openAt`, `close`, ...) while mounted. */
        controller?: { api?: PrimitiveContextMenuApi } | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `ContextMenu` on the headless path: composes
  // `contextMenuPrimitive` (point and anchor) with `Menu` (panel).
  import { contextMenuPrimitive } from "@bevelo/core/primitives/context-menu";
  import type { PrimitiveMenuApi, PrimitiveMenuOpenReason } from "@bevelo/core/primitives/menu";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Menu from "./menu.svelte";

  let { open = $bindable(), controller, ...rest }: ContextMenuProps = $props();

  const split = $derived(splitOptions(contextMenuPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(contextMenuPrimitive, () => ({ ...split.options, open }), _uid);
  const contextApi = handle.api;

  /** The primitive's api: `openAt`, `close`, `isOpen`, `point` and the rest. */
  export function api(): PrimitiveContextMenuApi {
    return handle.api;
  }

  let anchorEl: HTMLElement | undefined = $state(undefined);
  const menuController: { api?: PrimitiveMenuApi } = {};

  $effect(() => {
    return contextApi.attach({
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
    const { x, y } = split.options;
    if (x !== undefined || y !== undefined) {
      contextApi.setPoint(x ?? 0, y ?? 0);
    }
  });

  $effect(() => {
    const bridge = controller;
    if (bridge === undefined) return;
    bridge.api = contextApi;
    return () => {
      delete bridge.api;
    };
  });

  function anchor(): Element | undefined {
    handle.revision;
    return anchorEl;
  }

  function handleOpenChange(next: boolean): void {
    contextApi.setOpen(next);
    open = next;
    split.options.onOpenChange?.(next);
  }

  const root = $derived(handle.part("root"));
  const anchorPart = $derived(handle.part("anchor"));
  const hostPart = $derived(handle.part("host"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if anchorPart}<svelte:element this={anchorPart.tag} bind:this={anchorEl} {...partProps(anchorPart)}></svelte:element>{/if}
    {#if hostPart}<svelte:element this={hostPart.tag} {...partProps(hostPart)}></svelte:element>{/if}
    <Menu
      controller={menuController}
      {anchor}
      items={split.options.items}
      label={split.options.label}
      placement={split.options.placement}
      {open}
      defaultOpen={split.options.defaultOpen}
      onSelect={split.options.onSelect}
      closeOnSelect={split.options.closeOnSelect}
      hoverDelay={split.options.hoverDelay}
      schedule={split.options.schedule}
      onOpenChange={handleOpenChange}
    />
  </svelte:element>
{/if}
