<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    PanelPosition,
    PopupPlacementProps,
    PrimitiveMenuApi,
    PrimitiveMenuCommandNode,
    PrimitiveMenuOptions,
  } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Menu`. `open` is bindable. */
  export interface MenuProps
    extends PrimitiveProps<
      PrimitiveMenuOptions,
      PopupPlacementProps & {
        /** The arrow element the root panel points at its anchor. */
        arrow?: PanelPosition["arrow"];
        /** Distance the arrow keeps from the panel's corners. */
        arrowPadding?: number | undefined;
        /** Receives the menu's api while it is mounted. */
        controller?: { api?: PrimitiveMenuApi } | undefined;
        /** A checkbox row toggled: its next checked state and its id. */
        onCheckedChange?: ((checked: boolean, details: { readonly value: string }) => void) | undefined;
        /** A radio row was chosen: its id. */
        onChange?: ((value: string) => void) | undefined;
        /** Renders a command row's content in place of its label text. */
        item?: Snippet<[PrimitiveMenuCommandNode]> | undefined;
        /** A checked checkbox row's mark. */
        checkmark?: string | Snippet | undefined;
        /** A checked radio row's mark. */
        radioMark?: string | Snippet | undefined;
        /** A submenu row's arrow. */
        submenuArrow?: string | Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Menu` on the headless path: the primitive owns the
  // tree, the typeahead, the hover intent, and the dismissal arbitration;
  // core's slot bindings own every element concern; Svelte owns the recursive
  // rendering.
  import { menuCheckChange, menuPrimitive, resolvePlacement } from "@bevelo/core";
  import type {
    ChangeDetails,
    PrimitiveMenuTreeNode,
    PrimitiveMenuGroupNode,
    PrimitiveMenuSeparatorNode,
    PrimitiveMenuPanelNode,
    Child,
  } from "@bevelo/core";
  import { onDestroy, untrack } from "svelte";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import Describe from "./describe.svelte";

  let {
    open = $bindable(), side, align, offset, alignOffset, padding,
    boundary, arrow, arrowPadding, controller, onCheckedChange, onChange, item, checkmark = "✓",
    radioMark = "•", submenuArrow = "›", ...rest
  }: MenuProps = $props();

  const split = $derived(splitOptions(menuPrimitive, rest));

  const resolved = $derived(
    resolvePlacement({
      placement: split.options.placement,
      side,
      align,
      offset,
      alignOffset,
      padding,
      boundary,
      defaultPlacement: "bottom-start",
    }),
  );

  const rootPosition = $derived<PanelPosition>({
    offset: resolved.offset,
    alignOffset,
    padding: resolved.padding,
    boundary: resolved.boundary,
    arrow,
    arrowPadding,
  });

  const openBound = bound(open);

  const _uid = $props.id();
  const handle = usePrimitive(menuPrimitive, () => {
    const reportOpen = split.options.onOpenChange;
    const reportSelect = split.options.onSelect;
    return {
      ...split.options,
      // Always present, so a checkbox or radio row reports its change even when
      // the host does not handle onSelect.
      onSelect: (id: string) => {
        reportSelect?.(id);
        const change = menuCheckChange(split.options.items ?? [], id, (key) => handle.api.isChecked(key));
        if (change?.kind === "checkbox") onCheckedChange?.(change.checked, { value: change.value });
        else if (change?.kind === "radio") onChange?.(change.value);
      },
      placement: resolved.placement,
      // A thunk, not the object: the kernel's payload diff exempts function
      // identities, and a fresh object would resynchronize state every pass.
      position: split.options.position ?? (() => rootPosition),
      open: openBound.option(open),
      defaultOpen: open ?? split.options.defaultOpen,
      onOpenChange: (next: boolean, details?: ChangeDetails<string>) => {
        reportOpen?.(next, details);
        if (details?.canceled === true) return;
        openBound.reported(next);
        open = next;
      },
    };
  }, _uid);
  /** The primitive's api: open, close, toggle, isOpen, isChecked and the rest. */
  export function api(): PrimitiveMenuApi {
    return handle.api;
  }

  // The bridge a host passes at mount receives the api for the menu's lifetime.
  const bridge = untrack(() => controller);
  if (bridge !== undefined) {
    bridge.api = handle.api;
  }
  onDestroy(() => {
    if (bridge !== undefined) {
      delete bridge.api;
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
    return handle.api.nodes();
  });

  const rootAttrs = $derived({
    ...split.attrs,
    style: `position:fixed;left:0;top:0;${typeof split.attrs["style"] === "string" ? split.attrs["style"] : ""}`,
  });
</script>

{#snippet glyph(content: string | Snippet)}{#if typeof content === "function"}{@render content()}{:else}{content}{/if}{/snippet}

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
      {@const itemPart = handle.part("item", { index: commandNode.index })}
      {@const indicator = handle.part("indicator", { index: commandNode.index })}
      {@const iconPart = handle.part("icon", { index: commandNode.index })}
      {@const shortcut = handle.part("shortcut", { index: commandNode.index })}
      {@const arrowPart = handle.part("arrow", { index: commandNode.index })}
      {#if itemPart}
        <svelte:element this={itemPart.tag} use:bindPartAction={{ handle, name: "item", address: { index: commandNode.index }, revision: handle.revision }} {...partProps(itemPart)}>{#if (commandNode.kind === "checkbox" || commandNode.kind === "radio") && indicator}<svelte:element this={indicator.tag} {...partProps(indicator)}>{@render glyph(commandNode.kind === "radio" ? radioMark : checkmark)}</svelte:element>{/if}{#if iconPart && commandNode.item.icon !== undefined && (commandNode.item.icon as readonly Child[]).length > 0}<svelte:element this={iconPart.tag} {...partProps(iconPart)}>{#each commandNode.item.icon as readonly Child[] as child}<Describe node={child} />{/each}</svelte:element>{/if}<span data-menu-label="">{#if item}{@render item(commandNode)}{:else}{commandNode.item.label}{/if}</span>{#if (commandNode.item.shortcut ?? "") !== "" && shortcut}<svelte:element this={shortcut.tag} {...partProps(shortcut)}>{commandNode.item.shortcut}</svelte:element>{/if}{#if commandNode.kind === "submenu"}{#if arrowPart}<svelte:element this={arrowPart.tag} {...partProps(arrowPart)}>{@render glyph(submenuArrow)}</svelte:element>{/if}{#if commandNode.panel !== undefined}{@const panel = commandNode.panel as PrimitiveMenuPanelNode}{@const submenu = handle.part("submenu", { index: panel.index })}{#if submenu}<svelte:element this={submenu.tag} use:portal use:bindPartAction={{ handle, name: "submenu", address: { index: panel.index }, revision: handle.revision }} {...partProps(submenu)}>{@render menuNodes(panel.children)}</svelte:element>{/if}{/if}{/if}</svelte:element>
      {/if}
    {/if}
  {/each}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, rootAttrs)}>{@render menuNodes(nodes)}</svelte:element>
{/if}
