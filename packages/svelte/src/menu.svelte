<script lang="ts">
  // The Svelte adapter for `Menu` on the headless path: the primitive owns the
  // tree, the typeahead, the hover intent, and the dismissal arbitration;
  // core's slot bindings own every element concern; Svelte owns the recursive
  // rendering.
  import {
    menuPrimitive,
    resolvePlacement,
  } from "@bevelo/core";
  import type {
    PrimitiveMenuApi,
    PrimitiveMenuTreeNode,
    PrimitiveMenuCommandNode,
    PrimitiveMenuGroupNode,
    PrimitiveMenuSeparatorNode,
    PrimitiveMenuPanelNode,
    PanelPosition,
    Child,
  } from "@bevelo/core";
  import { onDestroy } from "svelte";
  import { bindPartAction, usePrimitive, partProps, portal } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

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

  const _uid = $props.id();
  const handle = usePrimitive(menuPrimitive, () => {
    const options: Record<string, unknown> = { items };
    if (open !== undefined) options["open"] = open;
    if (defaultOpen !== undefined) options["defaultOpen"] = defaultOpen;
    if (anchorFn !== undefined) options["anchor"] = anchorFn;
    options["placement"] = resolved.placement;
    // A thunk, not the object: the kernel's payload diff exempts function
    // identities, and a fresh object would resynchronize state every pass.
    options["position"] = () => rootPosition;
    if (label !== undefined) options["label"] = label;
    if (closeOnSelect !== undefined) options["closeOnSelect"] = closeOnSelect;
    if (hoverDelay !== undefined) options["hoverDelay"] = hoverDelay;
    if (schedule !== undefined) options["schedule"] = schedule;
    options["onSelect"] = onSelect ?? onselect;
    options["onOpenChange"] = onOpenChange ?? onopenchange;
    return options;
  }, _uid);
  const api = handle.api as unknown as PrimitiveMenuApi;

  const controllerBridge = controller as { api?: PrimitiveMenuApi } | undefined;
  if (controllerBridge !== undefined) {
    controllerBridge.api = api;
  }
  onDestroy(() => {
    if (controllerBridge !== undefined) {
      delete controllerBridge.api;
    }
  });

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
        <svelte:element this={item.tag} use:bindPartAction={{ handle: handle as never, name: "item", address: { index: commandNode.index }, revision: handle.revision }} {...partProps(item)}>{#if (commandNode.kind === "checkbox" || commandNode.kind === "radio") && indicator}<svelte:element this={indicator.tag} {...partProps(indicator)}>{commandNode.kind === "radio" ? "•" : "✓"}</svelte:element>{/if}{#if iconPart && commandNode.item.icon !== undefined && (commandNode.item.icon as readonly Child[]).length > 0}<svelte:element this={iconPart.tag} {...partProps(iconPart)}>{#each commandNode.item.icon as readonly Child[] as child}<Describe node={child} />{/each}</svelte:element>{/if}<span data-menu-label="">{commandNode.item.label}</span>{#if (commandNode.item.shortcut ?? "") !== "" && shortcut}<svelte:element this={shortcut.tag} {...partProps(shortcut)}>{commandNode.item.shortcut}</svelte:element>{/if}{#if commandNode.kind === "submenu"}{#if arrowPart}<svelte:element this={arrowPart.tag} {...partProps(arrowPart)}>›</svelte:element>{/if}{#if commandNode.panel !== undefined}{@const panel = commandNode.panel as PrimitiveMenuPanelNode}{@const submenu = handle.part("submenu", { index: panel.index })}{#if submenu}<svelte:element this={submenu.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "submenu", address: { index: panel.index }, revision: handle.revision }} {...partProps(submenu)}>{@render menuNodes(panel.children)}</svelte:element>{/if}{/if}{/if}</svelte:element>
      {/if}
    {/if}
  {/each}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, { ...rest, style: mergedStyle, ...(id !== undefined ? { id } : {}) })}>{@render menuNodes(nodes)}</svelte:element>
{/if}
