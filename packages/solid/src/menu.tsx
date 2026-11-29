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
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { For, Show, createEffect, createMemo, createSignal, onCleanup, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import {
  POINT_ANCHOR_ATTRIBUTE,
  bindSurface,
  createMenuPanel,
  createPanelHandlers,
  enabledIndex,
  isInsideMenu,
  pointAnchor,
  writeSurface,
} from "@ui-kit/core/bindings/menu-panel";
import type { KeyboardContext, MenuRuntimeStore, PanelHandlers } from "@ui-kit/core/bindings/menu-panel";
import { createElement as createDescription } from "@ui-kit/core";
import type {
  Description,
  DismissReason,
  LayerPhase,
  LayerPresence,
  Placement,
  Schedule,
} from "@ui-kit/core";
import {
  bindLayerPresence,
  whenSettled,
} from "@ui-kit/core";
import {
  MENU_ITEM_SELECTOR,
  MENU_ROOT_KEY,
  MENU_SUBMENU_PLACEMENT,
  menuPrimitive,
} from "@ui-kit/core/primitives/menu";
import type {
  PrimitiveMenuApi,
  PrimitiveMenuCommandNode,
  PrimitiveMenuFocusTarget,
  PrimitiveMenuGroupNode,
  PrimitiveMenuItem,
  PrimitiveMenuOpenReason,
  PrimitiveMenuOptions,
  PrimitiveMenuPanelNode,
  PrimitiveMenuSeparatorNode,
  PrimitiveMenuState,
  PrimitiveMenuTreeNode,
} from "@ui-kit/core/primitives/menu";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

/** The root part's state, as a render function sees it. */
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

export type MenuProps = {
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  anchor?: (() => Element | undefined) | undefined;
  items?: readonly PrimitiveMenuItem[] | undefined;
  placement?: Placement | undefined;
  label?: string | undefined;
  onSelect?: ((id: string) => void) | undefined;
  onOpenChange?: ((open: boolean, reason?: PrimitiveMenuOpenReason) => void) | undefined;
  contextTrigger?: (() => HTMLElement | undefined) | undefined;
  closeOnSelect?: boolean | undefined;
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

interface PanelSpec {
  readonly element: () => HTMLElement | null;
  readonly active: () => boolean;
  readonly anchor: () => Element | undefined;
  readonly placement: () => Placement;
  readonly onDismiss: (reason: DismissReason, event: Event) => boolean | void;
  readonly handlers: PanelHandlers | undefined;
}

/** One panel's DOM life, from core's `createMenuPanel`, re-applied whenever what it reads changes. */
function usePanelRuntime(key: string, store: MenuRuntimeStore, spec: PanelSpec): void {
  const binding = createMenuPanel(key, store);
  createEffect(() => {
    binding.sync({
      element: spec.element(),
      active: spec.active(),
      anchor: spec.anchor(),
      placement: spec.placement(),
      onDismiss: spec.onDismiss,
      handlers: spec.handlers,
    });
  });
  onCleanup(() => binding.dispose());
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

/** Description children as Solid nodes, the way the view-based component drew them. */
function descriptionContent(children: readonly unknown[] | undefined): JSX.Element {
  if (children === undefined) {
    return undefined as unknown as JSX.Element;
  }
  return (
    <For each={children}>
      {(child) => {
        if (child === null || child === undefined || typeof child === "boolean") {
          return undefined as unknown as JSX.Element;
        }
        if (typeof child === "string" || typeof child === "number" || typeof child === "bigint") {
          return String(child) as unknown as JSX.Element;
        }
        if (Array.isArray(child)) {
          return descriptionContent(child as readonly unknown[]) as JSX.Element;
        }
        if (typeof child === "object" && "tag" in (child as Record<string, unknown>)) {
          return createDescription(child as Description) as unknown as JSX.Element;
        }
        return child as JSX.Element;
      }}
    </For>
  ) as unknown as JSX.Element;
}

// ---------------------------------------------------------------------------
// The tree, rendered
// ---------------------------------------------------------------------------

interface NodeProps {
  readonly handle: MenuHandleInternals;
  readonly store: MenuRuntimeStore;
  readonly dismiss: (reason: DismissReason, event: Event) => boolean | void;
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
        <MenuNodes
          handle={props.handle}
          store={props.store}
          dismiss={props.dismiss}
          nodes={props.node.children}
        />,
      ] as unknown as JSX.Element)),
    undefined,
    { index: props.node.index },
  );
}

function MenuItemNode(
  props: NodeProps & { readonly node: PrimitiveMenuCommandNode },
): JSX.Element {
  const { handle, node, store, dismiss } = props;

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
            store={store}
            dismiss={dismiss}
            panel={node.panel as PrimitiveMenuPanelNode}
          />
        )}
      </Show>,
    ] as unknown as JSX.Element);

  return usePart(
    handle,
    "item",
    () =>
      lazyHost(
        {
          ref: (element: HTMLElement | null) => {
            if (element === null) {
              store.items.delete(node.key);
              return;
            }
            store.items.set(node.key, element);
          },
        },
        children,
      ),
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
  const { handle, panel, store, dismiss } = props;
  const api = handle.instance.api as PrimitiveMenuApi;
  const [element, setElement] = createSignal<HTMLElement | null>(null);
  const context = createMemo<KeyboardContext>(() => ({
    api,
    store,
    panelKey: panel.key,
    isRoot: false,
    panel: () => element(),
  }));
  const handlers = createPanelHandlers(() => context());
  let wait: (() => void) | null = null;

  usePanelRuntime(panel.key, store, {
    element: () => element(),
    active: () => !panel.exiting,
    anchor: () => store.items.get(panel.key) ?? undefined,
    placement: () => MENU_SUBMENU_PLACEMENT,
    onDismiss: dismiss,
    handlers,
  });

  createEffect(() => {
    const node = element();
    if (!panel.exiting) {
      wait?.();
      wait = null;
      return;
    }
    if (node === null) {
      api.endSubmenuExit(panel.key);
      return;
    }
    if (wait === null) {
      wait = whenSettled(node, () => {
        wait = null;
        api.endSubmenuExit(panel.key);
      });
    }
  });

  onCleanup(() => {
    wait?.();
    wait = null;
  });

  return usePart(
    handle,
    "submenu",
    () =>
      lazyHost(
        {
          ref: (node: HTMLElement | null) => {
            setElement(node);
            if (node === null) {
              store.panels.delete(panel.key);
              return;
            }
            store.panels.set(panel.key, node);
          },
        },
        once(() => (
          <MenuNodes handle={handle} nodes={panel.children} store={store} dismiss={dismiss} />
        )),
      ),
    undefined,
    { index: panel.index, portal: true },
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
  "contextTrigger",
  "closeOnSelect",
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
    const out: Record<string, unknown> = { items: local.items ?? [] };
    if (local.open !== undefined) out["open"] = local.open;
    if (local.defaultOpen !== undefined) out["defaultOpen"] = local.defaultOpen;
    if (local.anchor !== undefined) out["anchor"] = local.anchor;
    if (local.placement !== undefined) out["placement"] = local.placement;
    if (local.label !== undefined) out["label"] = local.label;
    if (local.onSelect !== undefined) out["onSelect"] = local.onSelect;
    if (local.onOpenChange !== undefined) out["onOpenChange"] = local.onOpenChange;
    if (local.contextTrigger !== undefined) out["contextTrigger"] = local.contextTrigger;
    if (local.closeOnSelect !== undefined) out["closeOnSelect"] = local.closeOnSelect;
    if (local.hoverDelay !== undefined) out["hoverDelay"] = local.hoverDelay;
    if (local.schedule !== undefined) out["schedule"] = local.schedule;
    return out as Partial<PrimitiveMenuOptions>;
  };

  const handle = usePrimitive(menuPrimitive, options);
  const api = handle.api;
  const state = (): MenuPartState => handle.state() as unknown as MenuPartState;
  const kernel = (): PrimitiveMenuState => {
    // Reading the revision subscribes the calling computation to the instance, so
    // a memo or effect that reads the kernel state re-runs on notify.
    handle.revision();
    return handle.instance.get() as PrimitiveMenuState;
  };

  const store: MenuRuntimeStore = { items: new Map(), panels: new Map(), engines: new Map() };

  const [panelElement, setPanelElement] = createSignal<HTMLElement | null>(null);
  let contextAnchor: Element | null = null;
  const [surfaceElement, setSurfaceElement] = createSignal<HTMLElement | null>(null);
  let surfaceWritten: Map<string, string | null> = new Map();
  let surfaceRelease: (() => void) | null = null;

  // ---- the tree, cached by structure -------------------------------------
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

  // ---- dismissals --------------------------------------------------------
  const rootDismiss = (reason: DismissReason, event: Event): boolean => {
    if (reason === "escape-key") {
      api.close();
      return true;
    }
    if (isInsideMenu(event.target, store, local.anchor?.(), surfaceElement())) {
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
    if (isInsideMenu(event.target, store, local.anchor?.(), surfaceElement())) {
      api.closeSubmenu();
      return false;
    }
    api.close();
    return true;
  };

  const rootContext: KeyboardContext = {
    api,
    store,
    panelKey: MENU_ROOT_KEY,
    isRoot: true,
    panel: () => panelElement(),
  };
  const rootHandlers = createPanelHandlers(() => rootContext);

  usePanelRuntime(MENU_ROOT_KEY, store, {
    element: () => panelElement(),
    active: () => state().open,
    anchor: () => contextAnchor ?? local.anchor?.(),
    placement: () => local.placement ?? "bottom-start",
    onDismiss: rootDismiss,
    handlers: rootHandlers,
  });

  // ---- presence ----------------------------------------------------------
  let presence: { element: HTMLElement; presence: LayerPresence } | null = null;
  createEffect(() => {
    const node = panelElement();
    if (node === null) {
      presence?.presence.stop();
      presence = null;
      return;
    }
    if (presence === null || presence.element !== node) {
      presence?.presence.stop();
      presence = {
        element: node,
        presence: bindLayerPresence(node, {
          isOpen: api.isOpen,
          phase: (next) => api.setPhase(next),
        }),
      };
    }
    presence.presence.update();
  });
  onCleanup(() => {
    presence?.presence.stop();
    presence = null;
  });

  // ---- pending focus -----------------------------------------------------
  createEffect(() => {
    const current = kernel();
    const target: PrimitiveMenuFocusTarget | undefined = current.pendingFocus;
    if (target === undefined) {
      return;
    }
    if (target.kind === "item") {
      store.items.get(target.key)?.focus();
      api.clearPendingFocus(target);
      return;
    }
    const panel = target.key === MENU_ROOT_KEY
      ? panelElement()
      : store.panels.get(target.key) ?? null;
    if (panel === null) {
      if (!api.isOpen()) {
        api.clearPendingFocus(target);
      }
      return;
    }
    const engine = store.engines.get(target.key);
    const index = enabledIndex(panel);
    if (index >= 0) {
      if (engine !== undefined) {
        engine.focus(index);
      } else {
        panel.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)[index]?.focus();
      }
    } else if (target.key !== MENU_ROOT_KEY) {
      panel.focus();
    }
    api.clearPendingFocus(target);
  });

  // ---- the context anchor's lifetime -------------------------------------
  let wasOpen = false;
  createEffect(() => {
    const current = kernel();
    const now = api.isOpen();
    if (wasOpen && !now) {
      const marker = contextAnchor;
      if (marker !== null && marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        marker.remove();
      }
      contextAnchor = null;
    }
    wasOpen = now;
    if (now && !current.contextOpen && contextAnchor !== null) {
      const marker = contextAnchor;
      if (marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        marker.remove();
      }
      contextAnchor = null;
    }
  });

  // ---- the context area --------------------------------------------------
  const openFromContext = (next: Element): void => {
    api.cancel();
    const previous = contextAnchor;
    if (previous !== null && previous !== next && previous.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
      previous.remove();
    }
    contextAnchor = next;
    if (api.isOpen()) {
      // A second right-click in the area moves the open panel: the anchor is a
      // signal the runtime effect reads, so the position follows.
      return;
    }
    api.open("context-menu");
  };

  createEffect(() => {
    // The surface's open state is a function of the panel's, so this effect has
    // to follow the instance as well as the host's getter.
    handle.revision();
    const next = local.contextTrigger?.() ?? null;
    if (next !== surfaceElement()) {
      surfaceRelease?.();
      surfaceRelease = null;
      setSurfaceElement(next);
      surfaceWritten = new Map();
      if (next !== null) {
        surfaceRelease = bindSurface(
          next,
          openFromContext,
          () => pointAnchor(next.ownerDocument, contextAnchor as HTMLElement | null),
          surfaceWritten,
        );
      }
    }
    const current = surfaceElement();
    if (current !== null) {
      writeSurface(current, surfaceWritten, {
        "data-slot": "menu-context-trigger",
        "data-state": api.isOpen() && contextAnchor !== null ? "open" : "closed",
      });
    }
  });

  onCleanup(() => {
    surfaceRelease?.();
    surfaceRelease = null;
    const marker = contextAnchor;
    if (marker !== null && marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
      marker.remove();
    }
    contextAnchor = null;
    api.cancel();
  });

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
          style: rootStyle(local.style),
          ref: (node: HTMLElement | null) => {
            setPanelElement(node);
            if (node === null) {
              store.panels.delete(MENU_ROOT_KEY);
              return;
            }
            store.panels.set(MENU_ROOT_KEY, node);
          },
        },
        once(
          () => (
            <Show when={state().showing === true}>
              <MenuNodes
                handle={handle as unknown as MenuHandleInternals}
                nodes={tree()}
                store={store}
                dismiss={submenuDismiss}
              />
            </Show>
          ),
        ),
      ),
    local.render as HeadlessPartRender<Record<string, unknown>> | undefined,
    { portal: true },
  );
}

export {
  MenuRoot,
  MenuItem,
  MenuIndicator,
  MenuIcon,
  MenuArrow,
  MenuLabel,
} from "./menu-parts";
