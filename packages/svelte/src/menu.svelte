<script lang="ts">
  // The Svelte adapter for `Menu` on the headless path: the primitive owns the
  // tree, the typeahead, the hover intent, and the dismissal arbitration;
  // core's panel bindings own positioning, presence, and keyboard roving;
  // Svelte owns the recursive rendering, the context-menu surface binding, and
  // the point anchor a right-click needs.
  import {
    menuPrimitive,
    resolvePlacement,
    createMenuPanel,
    createPanelHandlers,
    bindLayerPresence,
    isInsideMenu,
    whenSettled,
    MENU_ROOT_KEY,
    MENU_SUBMENU_PLACEMENT,
  } from "@ui-kit/core";
  import type {
    PrimitiveMenuApi,
    PrimitiveMenuTreeNode,
    PrimitiveMenuCommandNode,
    PrimitiveMenuGroupNode,
    PrimitiveMenuSeparatorNode,
    PrimitiveMenuPanelNode,
    MenuRuntimeStore,
    MenuPanel,
    KeyboardContext,
    DismissReason,
    LayerPresence,
    PanelPosition,
    Child,
  } from "@ui-kit/core";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps, portal } from "./headless.svelte";
  import Describe from "./describe.svelte";
  import {
    POINT_ANCHOR_ATTRIBUTE,
    bindSurface,
    pointAnchor,
    writeSurface,
    type SurfaceAction,
  } from "@ui-kit/core/bindings/menu-panel";

  let {
    open = undefined, defaultOpen = undefined, anchor: anchorFn = undefined,
    items = [], placement = undefined, side = undefined, align = undefined,
    sideOffset = undefined, alignOffset = undefined, collisionPadding = undefined,
    collisionBoundary = undefined, arrow = undefined, arrowPadding = undefined,
    label = undefined, contextTrigger = undefined, closeOnSelect = undefined,
    hoverDelay = undefined, schedule = undefined, controller = undefined, id = undefined,
    onselect = undefined, onopenchange = undefined,
    onSelect = undefined, onOpenChange = undefined, style: hostStyle = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const resolved = $derived(
    resolvePlacement({
      placement: placement as never,
      side: side as never,
      align: align as never,
      sideOffset: sideOffset as number | undefined,
      alignOffset: alignOffset as number | undefined,
      collisionPadding: collisionPadding as never,
      collisionBoundary: collisionBoundary as never,
      defaultPlacement: "bottom-start",
    }),
  );

  const rootPosition = $derived({
    offset: resolved.offset,
    alignOffset,
    padding: resolved.padding,
    boundary: resolved.boundary,
    arrow: arrow as never,
    arrowPadding,
  } as PanelPosition);

  const handle = usePrimitive(menuPrimitive, () => {
    const options: Record<string, unknown> = { items };
    if (open !== undefined) options["open"] = open;
    if (defaultOpen !== undefined) options["defaultOpen"] = defaultOpen;
    if (anchorFn !== undefined) options["anchor"] = anchorFn;
    options["placement"] = resolved.placement;
    if (label !== undefined) options["label"] = label;
    if (closeOnSelect !== undefined) options["closeOnSelect"] = closeOnSelect;
    if (hoverDelay !== undefined) options["hoverDelay"] = hoverDelay;
    if (schedule !== undefined) options["schedule"] = schedule;
    options["onSelect"] = onSelect ?? onselect;
    options["onOpenChange"] = onOpenChange ?? onopenchange;
    return options;
  });
  const api = handle.api as unknown as PrimitiveMenuApi;

  const controllerBridge = controller as { api?: PrimitiveMenuApi } | undefined;
  if (controllerBridge !== undefined) {
    controllerBridge.api = api;
  }

  const store: MenuRuntimeStore = { items: new Map(), panels: new Map(), engines: new Map() };

  interface PanelRuntime {
    readonly key: string;
    readonly binding: MenuPanel;
    readonly context: KeyboardContext;
    readonly handlers: unknown;
    element: HTMLElement | null;
    exiting: boolean;
    isRoot: boolean;
    placement: unknown;
    position: PanelPosition | undefined;
    anchor: () => Element | undefined;
    wait: (() => void) | null;
  }

  let panelNode = $state<HTMLElement | null>(null);
  let contextAnchor: Element | null = null;
  let surfaceElement: HTMLElement | null = null;
  let surfaceWritten: Map<string, string | null> | null = null;
  let surfaceRelease: (() => void) | null = null;

  const isInside = (target: unknown): boolean =>
    isInsideMenu(target as EventTarget | null, store, (anchorFn as (() => Element | undefined) | undefined)?.(), surfaceElement);

  const rootDismiss = (reason: DismissReason, event: Event): boolean => {
    if (reason === "escape-key") {
      api.close();
      return true;
    }
    if (isInside(event.target)) {
      return false;
    }
    api.close();
    return true;
  };
  const submenuDismiss = (reason: DismissReason, event: Event): boolean => {
    if (reason === "escape-key") {
      api.closeSubmenu();
      return true;
    }
    if (isInside(event.target)) {
      api.closeSubmenu();
      return false;
    }
    api.close();
    return true;
  };

  const runtimes = new Map<string, PanelRuntime>();
  const runtimeFor = (key: string, isRoot: boolean): PanelRuntime => {
    let runtime = runtimes.get(key);
    if (runtime === undefined) {
      const binding = createMenuPanel(key, store);
      const context: KeyboardContext = {
        api,
        store,
        panelKey: key,
        isRoot,
        panel: () => runtime!.element,
      };
      runtime = {
        key,
        binding,
        context,
        handlers: createPanelHandlers(() => context),
        element: null,
        exiting: false,
        isRoot,
        placement: isRoot ? resolved.placement : MENU_SUBMENU_PLACEMENT,
        position: undefined,
        anchor: () => undefined,
        wait: null,
      };
      runtimes.set(key, runtime);
    }
    return runtime;
  };
  const disposeRuntime = (runtime: PanelRuntime): void => {
    runtime.wait?.();
    runtime.wait = null;
    runtime.binding.dispose();
    runtimes.delete(runtime.key);
  };

  // The render-pass panel metadata, derived by walking the tree: which submenu
  // panels exist this commit, and which are exiting.
  const treePanels = $derived.by(() => {
    handle.revision;
    const map = new Map<string, { exiting: boolean }>();
    const walk = (nodes: readonly PrimitiveMenuTreeNode[]): void => {
      for (const node of nodes) {
        if (node.kind === "group") {
          walk((node as PrimitiveMenuGroupNode).children);
          continue;
        }
        if (node.kind === "submenu") {
          const panel = (node as PrimitiveMenuCommandNode).panel;
          if (panel !== undefined) {
            map.set(panel.key, { exiting: panel.exiting === true });
            walk(panel.children);
          }
        }
      }
    };
    const rootState = (handle.part("root")?.state ?? {}) as { showing?: boolean };
    if (rootState.showing === true) {
      walk(api.nodes());
    }
    return map;
  });

  const rootRuntime = runtimeFor(MENU_ROOT_KEY, true);

  let presence: { element: HTMLElement; presence: LayerPresence } | null = null;
  let wasOpen = false;

  const surfaceAction: { current: SurfaceAction } = {
    current: {
      openFromContext: () => {},
    },
  };
  surfaceAction.current = {
    openFromContext(next: Element): void {
      api.cancel();
      const previous = contextAnchor;
      if (previous !== null && previous !== next && previous.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        (previous as HTMLElement).remove();
      }
      contextAnchor = next;
      if (api.isOpen()) {
        syncPanels();
        return;
      }
      api.open("context-menu");
    },
  };

  function syncPanels(): void {
    const state = handle.state as unknown as { open?: boolean; contextOpen?: boolean };
    rootRuntime.element = panelNode;
    rootRuntime.placement = resolved.placement;
    rootRuntime.position = rootPosition;
    rootRuntime.anchor = () =>
      contextAnchor ?? (anchorFn as (() => Element | undefined) | undefined)?.();
    rootRuntime.binding.sync({
      element: rootRuntime.element,
      active: state.open === true,
      anchor: rootRuntime.anchor(),
      placement: resolved.placement,
      position: rootPosition,
      onDismiss: rootDismiss,
      handlers: rootRuntime.handlers as never,
    });

    for (const [key, meta] of treePanels) {
      const runtime = runtimeFor(key, false);
      runtime.exiting = meta.exiting;
      runtime.element = store.panels.get(key) ?? null;
      runtime.anchor = () => store.items.get(key) ?? undefined;
      runtime.binding.sync({
        element: runtime.element,
        active: !meta.exiting,
        anchor: runtime.anchor(),
        placement: MENU_SUBMENU_PLACEMENT,
        position: undefined,
        onDismiss: submenuDismiss,
        handlers: runtime.handlers as never,
      });

      if (!meta.exiting) {
        runtime.wait?.();
        runtime.wait = null;
      } else if (runtime.element === null) {
        api.endSubmenuExit(key);
      } else if (runtime.wait === null) {
        const node = runtime.element;
        runtime.wait = whenSettled(node, () => {
          runtime.wait = null;
          api.endSubmenuExit(key);
        });
      }
    }

    for (const [key, runtime] of [...runtimes]) {
      if (key !== MENU_ROOT_KEY && !treePanels.has(key)) {
        disposeRuntime(runtime);
      }
    }

    const node = panelNode;
    if (node === null) {
      presence?.presence.stop();
      presence = null;
    } else {
      if (presence === null || presence.element !== node) {
        presence?.presence.stop();
        presence = {
          element: node,
          presence: bindLayerPresence(node, {
            isOpen: () => api.isOpen(),
            phase: (next) => api.setPhase(next),
          }),
        };
      }
      presence.presence.update();
    }

    const now = api.isOpen();
    if (wasOpen && !now) {
      const marker = contextAnchor;
      if (marker !== null && marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        (marker as HTMLElement).remove();
      }
      contextAnchor = null;
    }
    wasOpen = now;
    if (now && state.contextOpen !== true && contextAnchor !== null) {
      const marker = contextAnchor;
      if (marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        (marker as HTMLElement).remove();
      }
      contextAnchor = null;
    }

    const next = (contextTrigger as (() => HTMLElement | null) | undefined)?.() ?? null;
    if (next !== surfaceElement) {
      surfaceRelease?.();
      surfaceRelease = null;
      surfaceElement = next;
      surfaceWritten = next === null ? null : new Map<string, string | null>();
      if (next !== null) {
        surfaceRelease = bindSurface(
          next,
          surfaceAction,
          () => pointAnchor(next.ownerDocument, contextAnchor as HTMLElement | null),
          surfaceWritten ?? new Map<string, string | null>(),
        );
      }
    }
    const current = surfaceElement;
    if (current !== null && surfaceWritten !== null) {
      writeSurface(current, surfaceWritten, {
        "data-slot": "menu-context-trigger",
        "data-state": api.isOpen() && contextAnchor !== null ? "open" : "closed",
      });
    }
  }

  $effect(() => {
    handle.revision;
    treePanels;
    syncPanels();
  });

  onDestroy(() => {
    surfaceRelease?.();
    surfaceRelease = null;
    presence?.presence.stop();
    presence = null;
    const marker = contextAnchor;
    if (marker !== null && marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
      (marker as HTMLElement).remove();
    }
    contextAnchor = null;
    for (const runtime of [...runtimes.values()]) {
      disposeRuntime(runtime);
    }
    api.cancel();
    if (controllerBridge !== undefined) {
      delete controllerBridge.api;
    }
    panelNode?.remove();
    for (const node of store.panels.values()) {
      node.remove();
    }
  });

  // Keyed store registration actions.
  function trackItem(node: HTMLElement, key: string): { update(next: string): void; destroy(): void } {
    let current = key;
    store.items.set(current, node);
    return {
      update(next: string) {
        store.items.delete(current);
        current = next;
        store.items.set(current, node);
      },
      destroy() {
        store.items.delete(current);
      },
    };
  }
  function trackPanel(node: HTMLElement, key: string): { update(next: string): void; destroy(): void } {
    let current = key;
    store.panels.set(current, node);
    return {
      update(next: string) {
        store.panels.delete(current);
        current = next;
        store.panels.set(current, node);
      },
      destroy() {
        store.panels.delete(current);
      },
    };
  }
  function trackRootPanel(node: HTMLElement): void {
    store.panels.set(MENU_ROOT_KEY, node);
  }

  const root = $derived(handle.part("root"));
  const rootState = $derived((handle.part("root")?.state ?? {}) as { showing?: boolean });
  // `api.nodes()` is not revision-tracked on its own: the derived reads the
  // revision first, so the snippet re-evaluates when the machine moves.
  const nodes = $derived.by(() => {
    handle.revision;
    if (rootState.showing !== true) {
      return [] as readonly PrimitiveMenuTreeNode[];
    }
    return api.nodes();
  });

  const mergedStyle = $derived(
    `position:fixed;left:0;top:0;${typeof hostStyle === "string" ? hostStyle : ""}`,
  );
</script>

{#snippet menuNodes(nodes: readonly PrimitiveMenuTreeNode[])}
  {#each nodes as node (node.key)}
    {#if node.kind === "group"}
      {@const groupNode = node as PrimitiveMenuGroupNode}
      {@const group = handle.part("group", { index: groupNode.index })}
      {@const groupLabel = handle.part("label", { index: groupNode.index })}
      {#if group}
        <svelte:element this={group.tag} {...partProps(group)}>{#if groupNode.item.label !== "" && groupLabel}<svelte:element this={groupLabel.tag} {...partProps(groupLabel)}>{groupNode.item.label}</svelte:element>{/if}{@render menuNodes(groupNode.children)}</svelte:element>
      {/if}
    {:else if node.kind === "separator"}
      {@const sepNode = node as PrimitiveMenuSeparatorNode}
      {@const separator = handle.part("separator", { index: sepNode.index })}
      {#if separator}<svelte:element this={separator.tag} {...partProps(separator)}></svelte:element>{/if}
    {:else}
      {@const commandNode = node as PrimitiveMenuCommandNode}
      {@const item = handle.part("item", { index: commandNode.index })}
      {@const indicator = handle.part("indicator", { index: commandNode.index })}
      {@const iconPart = handle.part("icon", { index: commandNode.index })}
      {@const shortcut = handle.part("shortcut", { index: commandNode.index })}
      {@const arrowPart = handle.part("arrow", { index: commandNode.index })}
      {#if item}
        <svelte:element this={item.tag} use:trackItem={commandNode.key} {...partProps(item)}>{#if (commandNode.kind === "checkbox" || commandNode.kind === "radio") && indicator}<svelte:element this={indicator.tag} {...partProps(indicator)}>{commandNode.kind === "radio" ? "•" : "✓"}</svelte:element>{/if}{#if iconPart && commandNode.item.icon !== undefined && (commandNode.item.icon as readonly Child[]).length > 0}<svelte:element this={iconPart.tag} {...partProps(iconPart)}>{#each commandNode.item.icon as readonly Child[] as child}<Describe node={child} />{/each}</svelte:element>{/if}<span data-menu-label="">{commandNode.item.label}</span>{#if (commandNode.item.shortcut ?? "") !== "" && shortcut}<svelte:element this={shortcut.tag} {...partProps(shortcut)}>{commandNode.item.shortcut}</svelte:element>{/if}{#if commandNode.kind === "submenu"}{#if arrowPart}<svelte:element this={arrowPart.tag} {...partProps(arrowPart)}>›</svelte:element>{/if}{#if commandNode.panel !== undefined}{@const panel = commandNode.panel as PrimitiveMenuPanelNode}{@const submenu = handle.part("submenu", { index: panel.index })}{#if submenu}<svelte:element this={submenu.tag} use:trackPanel={panel.key} use:portal {...partProps(submenu)}>{@render menuNodes(panel.children)}</svelte:element>{/if}{/if}{/if}</svelte:element>
      {/if}
    {/if}
  {/each}
{/snippet}

{#if root}
  <svelte:element this={root.tag} bind:this={panelNode} use:trackRootPanel use:portal {...partProps(root, { ...rest, style: mergedStyle, ...(id !== undefined ? { id } : {}) })}>{@render menuNodes(nodes)}</svelte:element>
{/if}
