// The Solid adapter for the menu primitive.
//
// The primitive owns the open value, the submenu chain, the checked copies, the
// typeahead prefix and every attribute a row or panel carries; this file owns
// every element. The split is the same as React's ./menu.tsx — the tree is data
// (`api.nodes()`), focus is a roving engine per panel, and positioning, layers,
// presence and dismissal are DOM work reported back through the kernel's api.
//
// Two Solid-specific decisions:
//
// - **The tree is cached by structure.** Solid's `<For>` walks an array by item
//   identity, so a fresh node object per notify would recreate every row and throw
//   focus away on a highlight change. The tree is rebuilt only when the fields
//   that *shape* it change (items, open path, checks, closing panels); an
//   attribute-only change re-reads `part()` in place instead.
// - **Every element reader is a signal.** A ref writes a signal, and each effect
//   reads it, so an element that appears after the first render still gets its
//   runtime bound.
//
// @stable — follows semver.

import { For, Show, createEffect, createSignal, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { resolvePlacement } from "@bevelo/core";
import type {
  LayerPhase,
  PanelPosition,
  PopupPlacement,
  PopupPlacementProps,
  Schedule,
} from "@bevelo/core";
import { menuCheckChange, menuPrimitive } from "@bevelo/core/primitives/menu";
import { renderDescriptionChildren } from "./description-content";
import type {
  PrimitiveMenuApi,
  PrimitiveMenuCommandNode,
  PrimitiveMenuGroupNode,
  PrimitiveMenuItem,
  PrimitiveMenuOpenReason,
  PrimitiveMenuOptions,
  PrimitiveMenuPanelNode,
  PrimitiveMenuSeparatorNode,
  PrimitiveMenuState,
  PrimitiveMenuTreeNode,
} from "@bevelo/core/primitives/menu";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

/** The root part's state, as a render function sees it. */
// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export interface MenuPartState {
  readonly open: boolean;
  readonly phase: LayerPhase;
  readonly state: "open" | "closed";
  readonly contextOpen: boolean;
  readonly showing: boolean;
}

export interface MenuHandle {
  readonly api: PrimitiveMenuApi;
  readonly element: HTMLElement | null;
}

export type MenuProps = PopupPlacementProps & {
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  anchor?: (() => Element | undefined) | undefined;
  items?: readonly PrimitiveMenuItem[] | undefined;
  placement?: PopupPlacement | undefined;
  label?: string | undefined;
  onSelect?: ((id: string) => void) | undefined;
  onOpenChange?: ((open: boolean, reason?: PrimitiveMenuOpenReason) => void) | undefined;
  /** A checkbox row toggled: its next checked state and its id. */
  onCheckedChange?: ((checked: boolean, details: { readonly value: string }) => void) | undefined;
  /** A radio row was chosen: its id. */
  onChange?: ((value: string) => void) | undefined;
  /** Receives `open()`, `close()`, `isChecked()` and the rest of the api while mounted. */
  controller?: Controller<PrimitiveMenuApi> | undefined;
  contextTrigger?: (() => HTMLElement | undefined) | undefined;
  closeOnSelect?: boolean | undefined;
  /** Renders the root panel where it is written, inside the host's own surface. */
  inline?: boolean | undefined;
  /** What the open menu keeps from the page. Defaults to `"pointer"`. */
  modal?: boolean | "pointer" | undefined;
  hoverDelay?: number | undefined;
  schedule?: Schedule | undefined;
  class?: string | undefined;
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  render?: HeadlessPartRender<MenuPartState> | undefined;
  ref?: unknown;
  children?: JSX.Element | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type MenuHandleInternals = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

const BASE_STYLE = "position: fixed; left: 0; top: 0";

/** The panel's base position with the host's style on top, string or object. */
function rootStyle(style: JSX.CSSProperties | string | undefined): JSX.CSSProperties | string {
  if (style === undefined) {
    return BASE_STYLE;
  }
  if (typeof style === "string") {
    return BASE_STYLE + "; " + style;
  }
  return { position: "fixed", left: "0", top: "0", ...style };
}

/**
 * Host props with a lazy `children` getter.
 *
 * Reading `children` creates the host's child components, so it must not happen
 * while an attribute map is built: a part's props are read on every state
 * change, and building the children each time would create a second submenu
 * panel (a portal inserts itself as it is created) for every read.
 */
/** Creates a value once, however many times the getter is read. */
function once<Value>(create: () => Value): () => Value {
  let cached: { value: Value } | undefined;
  return () => (cached ??= { value: create() }).value;
}

function lazyHost(
  attrs: Record<string, unknown>,
  children: () => unknown,
): Record<string, unknown> {
  const host: Record<string, unknown> = { ...attrs };
  Object.defineProperty(host, "children", {
    enumerable: true,
    configurable: true,
    get: children,
  });
  return host;
}

/** Description children as Solid nodes. */
function descriptionContent(children: readonly unknown[] | undefined): JSX.Element {
  if (children === undefined) {
    return undefined as unknown as JSX.Element;
  }
  return renderDescriptionChildren(children);
}

// ---------------------------------------------------------------------------
// The tree, rendered
// ---------------------------------------------------------------------------

interface NodeProps {
  readonly handle: MenuHandleInternals;
}

function MenuPart(props: {
  readonly handle: MenuHandleInternals;
  readonly name: string;
  readonly index: number | undefined;
  readonly children?: JSX.Element;
}): JSX.Element {
  return usePart(
    props.handle,
    props.name,
    () => ({ children: props.children }),
    undefined,
    props.index === undefined ? undefined : { index: props.index },
  );
}

function MenuSeparatorNode(
  props: NodeProps & { readonly node: PrimitiveMenuSeparatorNode },
): JSX.Element {
  return usePart(props.handle, "separator", {}, undefined, { index: props.node.index });
}

function MenuGroupNode(
  props: NodeProps & { readonly node: PrimitiveMenuGroupNode },
): JSX.Element {
  return usePart(
    props.handle,
    "group",
    () =>
      lazyHost({}, once(() => [
        <Show when={props.node.item.label !== ""}>
          <MenuPart handle={props.handle} name="label" index={props.node.index}>
            {props.node.item.label}
          </MenuPart>
        </Show>,
        <MenuNodes handle={props.handle} nodes={props.node.children} />,
      ] as unknown as JSX.Element)),
    undefined,
    { index: props.node.index },
  );
}

function MenuItemNode(
  props: NodeProps & { readonly node: PrimitiveMenuCommandNode },
): JSX.Element {
  const { handle, node } = props;

  const children = once((): JSX.Element =>
    [
      <Show when={node.kind === "checkbox" || node.kind === "radio"}>
        <MenuPart handle={handle} name="indicator" index={node.index}>
          {node.kind === "radio" ? "\u2022" : "\u2713"}
        </MenuPart>
      </Show>,
      <Show when={(node.item.icon ?? []).length > 0}>
        <MenuPart handle={handle} name="icon" index={node.index}>
          {descriptionContent(node.item.icon)}
        </MenuPart>
      </Show>,
      <span data-menu-label="">{node.item.label}</span>,
      <Show when={(node.item.shortcut ?? "") !== ""}>
        <MenuPart handle={handle} name="shortcut" index={node.index}>
          {node.item.shortcut}
        </MenuPart>
      </Show>,
      <Show when={node.kind === "submenu"}>
        <MenuPart handle={handle} name="arrow" index={node.index}>
          {"\u203a"}
        </MenuPart>
      </Show>,
      <Show when={node.panel !== undefined}>
        {(_present) => (
          <SubmenuPanelNode
            handle={handle}
            panel={node.panel as PrimitiveMenuPanelNode}
          />
        )}
      </Show>,
    ] as unknown as JSX.Element);

  return usePart(
    handle,
    "item",
    () =>
      lazyHost({}, children),
    undefined,
    { index: node.index },
  );
}

function MenuNodes(
  props: NodeProps & { readonly nodes: readonly PrimitiveMenuTreeNode[] },
): JSX.Element {
  return (
    <For each={props.nodes}>
      {(node) => {
        if (node.kind === "group") {
          return <MenuGroupNode {...props} node={node} />;
        }
        if (node.kind === "separator") {
          return <MenuSeparatorNode {...props} node={node} />;
        }
        return <MenuItemNode {...props} node={node} />;
      }}
    </For>
  ) as unknown as JSX.Element;
}

interface SubmenuPanelProps extends NodeProps {
  readonly panel: PrimitiveMenuPanelNode;
}

function SubmenuPanelNode(props: SubmenuPanelProps): JSX.Element {
  return usePart(
    props.handle,
    "submenu",
    () =>
      lazyHost(
        {},
        once(() => <MenuNodes handle={props.handle} nodes={props.panel.children} />),
      ),
    undefined,
    { index: props.panel.index, portal: true },
  );
}

// ---------------------------------------------------------------------------
// The root
// ---------------------------------------------------------------------------

const OPTION_KEYS = [
  "open",
  "defaultOpen",
  "anchor",
  "items",
  "placement",
  "label",
  "onSelect",
  "onOpenChange",
  "onCheckedChange",
  "onChange",
  "controller",
  "side",
  "align",
  "offset",
  "alignOffset",
  "padding",
  "boundary",
  "contextTrigger",
  "closeOnSelect",
  "inline",
  "modal",
  "hoverDelay",
  "schedule",
  "class",
  "className",
  "style",
  "render",
  "ref",
  "children",
] as const;

export function Menu(props: MenuProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked.
  const options = (): Partial<PrimitiveMenuOptions> => {
    const out: Record<string, unknown> = { items: local.items ?? EMPTY_ITEMS };
    if (local.open !== undefined) out["open"] = local.open;
    if (local.defaultOpen !== undefined) out["defaultOpen"] = local.defaultOpen;
    if (local.anchor !== undefined) out["anchor"] = local.anchor;
    const resolved = resolvePlacement({
      placement: local.placement,
      side: local.side,
      align: local.align,
      offset: local.offset,
      alignOffset: local.alignOffset,
      padding: local.padding,
      boundary: local.boundary,
      defaultPlacement: "bottom-start",
    });
    out["placement"] = resolved.placement;
    const position = {
      offset: resolved.offset,
      alignOffset: local.alignOffset,
      padding: resolved.padding,
      boundary: resolved.boundary,
    } as PanelPosition;
    // A thunk, not the object: the kernel's payload diff exempts function
    // identities, and a fresh object would resynchronize state every pass.
    out["position"] = () => position;
    if (local.label !== undefined) out["label"] = local.label;
    // Always present, so a checkbox or radio row reports its change even when
    // the host does not handle onSelect.
    out["onSelect"] = (id: string): void => {
      local.onSelect?.(id);
      const change = menuCheckChange(local.items ?? EMPTY_ITEMS, id, (key) => handle.api.isChecked(key));
      if (change?.kind === "checkbox") local.onCheckedChange?.(change.checked, { value: change.value });
      else if (change?.kind === "radio") local.onChange?.(change.value);
    };
    if (local.onOpenChange !== undefined) out["onOpenChange"] = local.onOpenChange;
    if (local.contextTrigger !== undefined) out["contextTrigger"] = local.contextTrigger;
    if (local.closeOnSelect !== undefined) out["closeOnSelect"] = local.closeOnSelect;
    if (local.inline !== undefined) out["inline"] = local.inline;
    out["modal"] = local.modal ?? "pointer";
    if (local.hoverDelay !== undefined) out["hoverDelay"] = local.hoverDelay;
    if (local.schedule !== undefined) out["schedule"] = local.schedule;
    return out as Partial<PrimitiveMenuOptions>;
  };

  const handle = usePrimitive(menuPrimitive, options);
  const api = handle.api;
  useControllerAttach(local.controller, api);
  const state = (): MenuPartState => handle.state() as unknown as MenuPartState;
  const kernel = (): PrimitiveMenuState => {
    // Reading the revision subscribes the calling computation to the instance, so
    // a memo or effect that reads the kernel state re-runs on notify.
    handle.revision();
    return handle.instance.get() as PrimitiveMenuState;
  };

  // ---- the tree, cached by structure -------------------------------------
  // Solid's <For> walks an array by item identity, so a fresh node object per
  // notify would recreate every row and throw focus away on a highlight change.
  let cache: { key: string; nodes: readonly PrimitiveMenuTreeNode[] } | undefined;
  const tree = (): readonly PrimitiveMenuTreeNode[] => {
    const current = kernel();
    const items = handle.instance.options().items ?? [];
    const key = JSON.stringify([items, current.openPath, current.checks, current.closing]);
    if (cache === undefined || cache.key !== key) {
      cache = { key, nodes: api.nodes() };
    }
    return cache.nodes;
  };

  // The panel element only feeds the host's handle; every other element concern
  // (positioning, dismissal, presence, focus, the context area) is the core
  // runtime's, bound through the slots.
  const [panelElement, setPanelElement] = createSignal<HTMLElement | null>(null);

  // ---- the handle the host holds -----------------------------------------
  createEffect(() => {
    const host = local.ref;
    if (host === undefined || host === null) {
      return;
    }
    const value: MenuHandle = { api, element: panelElement() };
    if (typeof host === "function") {
      (host as (handle: MenuHandle) => void)(value);
      return;
    }
    (host as { current: MenuHandle | null }).current = value;
  });

  // ---- the root part -----------------------------------------------------
  return usePart(
    handle as unknown as MenuHandleInternals,
    "root",
    () =>
      lazyHost(
        {
          ...element,
          class: local.class,
          className: local.className,
          style: local.inline === true ? local.style : rootStyle(local.style),
          ref: setPanelElement,
        },
        once(
          () => (
            <Show when={state().showing === true}>
              <MenuNodes
                handle={handle as unknown as MenuHandleInternals}
                nodes={tree()}
              />
            </Show>
          ),
        ),
      ),
    local.render as HeadlessPartRender<Record<string, unknown>> | undefined,
  );
}

/** A controller for a `Menu`: its api (`open`, `close`, `isChecked`, ...), once it is mounted. */
export function createMenuController(): Controller<PrimitiveMenuApi> {
  return createController<PrimitiveMenuApi>();
}

export {
  MenuRootPart,
  MenuItemPart,
  MenuIndicatorPart,
  MenuIconPart,
  MenuArrowPart,
  MenuLabelPart,
} from "./menu-parts";
