// The React adapter for the menu primitive.
//
// The primitive owns the open value, the submenu chain, the checked copies, the
// typeahead prefix and every attribute a row or panel carries; this file owns
// every element. It is the largest adapter in the kit because a menu is the
// component with the most DOM contracts, so the split is worth naming:
//
// - **The tree is data.** `api.nodes()` is the kernel's pure tree (the same one
//   its slots read), and this file walks it to place rows, groups and panels.
//   `index` from each node is the part address, so a row rendered here and the
//   same row rendered by a composition surface carry identical attributes.
//
// - **Focus is DOM work.** One roving engine per open panel (`createRovingFocus`)
//   gives the panel its single tab stop and its arrow/Home/End movement; the
//   kernel's `keydown` decides what a key *means* — open a submenu, close one,
//   activate a row, start a typeahead search — and this file moves focus where
//   the returned action says. `state.pendingFocus` is the same seam coming back
//   the other way: the kernel asks, this file focuses, then clears it.
//
// - **Positioning and layers are DOM work.** `positionElement` writes the
//   transform against the host's anchor (or the point a context gesture
//   synthesized), `bindDismissals` turns Escape and outside presses into api
//   calls, and `bindLayerPresence` reports the entry/exit phase so the kernel's
//   `data-starting-style` / `data-ending-style` / `inert` / `hidden` are true.
//
// - **A submenu is its own layer.** It is portalled, positioned beside its row,
//   and dismissed on its own: Escape closes the deepest panel first, so two open
//   panels never close from one press. Its exit animation is the kernel's
//   `closing` ledger plus `whenSettled` here, which reports back.
//
// - **The context area is the host's element.** Right-click, long press and
//   Shift+F10 are bound onto whatever `contextTrigger()` names, the part hook
//   (`data-slot="menu-context-trigger"`) and the open state are written onto it,
//   and every write is remembered and restored when the host points the prop
//   elsewhere or the menu is disposed.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment, useCallback, useMemo, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import {
  bindLayerPresence,
  resolvePlacement,
  whenSettled,
} from "@ui-kit/core";
import type {
  ChangeDetails,
  Child,
  DismissReason,
  LayerPhase,
  LayerPresence,
  Placement,
  PopupPlacementProps,
  Schedule,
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
  PrimitiveMenuOptions,
  PrimitiveMenuPanelNode,
  PrimitiveMenuSeparatorNode,
  PrimitiveMenuTreeNode,
} from "@ui-kit/core/primitives/menu";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { PortalTargetProvider } from "./portal-context";
import { mergeRefs } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";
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
import type {
  KeyboardContext,
  MenuPanel,
  MenuRuntimeStore,
  PanelHandlers,
  PanelPosition,
  SurfaceAction,
} from "@ui-kit/core/bindings/menu-panel";

/** The root part's state, as a render function sees it. */
export interface MenuPartState {
  readonly open: boolean;
  readonly phase: LayerPhase;
  readonly state: "open" | "closed";
  readonly contextOpen: boolean;
  readonly showing: boolean;
}

export type MenuProps = PopupPlacementProps & {
  /** The host's value. A present value makes the panel controlled. */
  open?: boolean | undefined;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** The anchor element; read again on every reposition. */
  anchor?: (() => Element | undefined) | undefined;
  /** Commands, separators, groups and submenus. */
  items?: readonly PrimitiveMenuItem[] | undefined;
  /** Preferred side for the root panel; flips when there is no room. `side`/`align` compose into this. */
  placement?: Placement | undefined;
  /**
   * Distance kept between the root panel's arrow and its corners when the arrow
   * would otherwise point outside the panel.
   */
  arrowPadding?: number | undefined;
  /** The root panel's arrow element, positioned along its anchor-facing edge. */
  arrow?: (() => HTMLElement | undefined) | undefined;
  /**
   * The element the panels portal into. Defaults to the document body; supply
   * one to render inside a shadow root, an iframe or a stacking context.
   */
  container?: HTMLElement | DocumentFragment | (() => HTMLElement | DocumentFragment | undefined) | undefined;
  /** Accessible name of the root panel. */
  label?: string | undefined;
  /** Reports an activated item by id, before the panel closes. */
  onSelect?: ((id: string) => void) | undefined;
  /** Reported whenever the open value changes. `details.reason` names the cause,
   * `details.event` the DOM event behind it, and `details.cancel()` keeps the
   * current open when the menu owns it. */
  onOpenChange?:
    | ((open: boolean, details: ChangeDetails<string>) => void)
    | undefined;
  /** A host-composed area that opens the menu at the pointer. */
  contextTrigger?: (() => HTMLElement | undefined) | undefined;
  /** Whether activating an item closes the panel. */
  closeOnSelect?: boolean | undefined;
  /** How long a hover waits before a submenu opens, in milliseconds. */
  hoverDelay?: number | undefined;
  /** The clock hover intent and the typeahead expiry run on. */
  schedule?: Schedule | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<MenuPartState>, MenuPartState> | undefined;
  /** Receives the root panel element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the menu's api (`open`, `close`, `openAt`, ...) while the menu is mounted. */
  controller?: Controller<PrimitiveMenuApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type MenuHandleInternals = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** Every element the current tree rendered, so a panel can find its row. */
/** Where the panel sits before the engine writes a transform. */
const BASE_STYLE: CSSProperties = { position: "fixed", left: "0", top: "0" };

interface PanelSpec {
  readonly element: () => HTMLElement | null;
  readonly active: () => boolean;
  readonly anchor: () => Element | undefined;
  readonly placement: () => Placement;
  readonly position: PanelPosition | undefined;
  readonly onDismiss: (reason: DismissReason, event: Event) => boolean | void;
  readonly handlers: PanelHandlers | undefined;
}

/**
 * One panel's DOM life, from core's `createMenuPanel`, applied after every commit.
 * `resync` re-applies it at once, for an anchor that moved outside a render.
 */
function usePanelRuntime(key: string, store: MenuRuntimeStore, spec: PanelSpec): { readonly resync: () => void } {
  const panel = useRef<MenuPanel | null>(null);
  panel.current ??= createMenuPanel(key, store);
  const binding = panel.current;
  const latest = useRef(spec);
  latest.current = spec;
  const resync = useCallback(() => {
    const current = latest.current;
    binding.sync({
      element: current.element(),
      active: current.active(),
      anchor: current.anchor(),
      placement: current.placement(),
      position: current.position,
      onDismiss: current.onDismiss,
      handlers: current.handlers,
    });
  }, [binding]);
  useIsomorphicLayoutEffect(() => {
    resync();
  });
  useIsomorphicLayoutEffect(() => () => binding.dispose(), [binding]);
  return { resync };
}

interface NodeProps {
  readonly handle: MenuHandleInternals;
  readonly store: MenuRuntimeStore;
  /** The submenu layer's dismissal, shared by every panel. */
  readonly dismiss: (reason: DismissReason, event: Event) => boolean | void;
}

/** One named part, placed by the adapter. */
function MenuPart(props: {
  readonly handle: MenuHandleInternals;
  readonly name: string;
  readonly index: number | undefined;
  readonly children?: ReactNode;
}): ReactNode {
  return usePart(
    props.handle,
    props.name,
    { children: props.children },
    undefined,
    props.index === undefined ? undefined : { index: props.index },
  );
}

function MenuSeparatorNode(props: NodeProps & { readonly node: PrimitiveMenuSeparatorNode }): ReactNode {
  return usePart(
    props.handle,
    "separator",
    {},
    undefined,
    { index: props.node.index },
  );
}

function MenuGroupNode(props: NodeProps & { readonly node: PrimitiveMenuGroupNode }): ReactNode {
  const { handle, node, store, dismiss } = props;
  const children: ReactNode[] = [];
  if (node.item.label !== "") {
    children.push(
      createElement(
        MenuPart,
        { key: "label", handle, name: "label", index: node.index },
        node.item.label,
      ),
    );
  }
  children.push(
    createElement(MenuNodes, { key: "children", handle, nodes: node.children, store, dismiss }),
  );
  return usePart(handle, "group", { children }, undefined, { index: node.index });
}

function MenuItemNode(props: NodeProps & { readonly node: PrimitiveMenuCommandNode }): ReactNode {
  const { handle, node, store, dismiss } = props;
  const ref = useCallback(
    (element: HTMLElement | null) => {
      if (element === null) {
        store.items.delete(node.key);
        return;
      }
      store.items.set(node.key, element);
    },
    [store, node.key],
  );
  const children: ReactNode[] = [];
  if (node.kind === "checkbox" || node.kind === "radio") {
    children.push(
      createElement(
        MenuPart,
        { key: "indicator", handle, name: "indicator", index: node.index },
        node.kind === "radio" ? "\u2022" : "\u2713",
      ),
    );
  }
  const icon = node.item.icon;
  if (icon !== undefined && icon.length > 0) {
    children.push(
      createElement(
        MenuPart,
        { key: "icon", handle, name: "icon", index: node.index },
        descriptionNodes(icon as readonly Child[]),
      ),
    );
  }
  children.push(createElement("span", { key: "label", "data-menu-label": "" }, node.item.label));
  if ((node.item.shortcut ?? "") !== "") {
    children.push(
      createElement(
        MenuPart,
        { key: "shortcut", handle, name: "shortcut", index: node.index },
        node.item.shortcut,
      ),
    );
  }
  if (node.kind === "submenu") {
    children.push(
      createElement(
        MenuPart,
        { key: "arrow", handle, name: "arrow", index: node.index },
        "\u203a",
      ),
    );
    if (node.panel !== undefined) {
      children.push(
        createElement(SubmenuPanelNode, {
          key: "panel:" + node.key,
          handle,
          store,
          dismiss,
          panel: node.panel,
        }),
      );
    }
  }
  return usePart(handle, "item", { ref, children }, undefined, { index: node.index });
}

function MenuNodes(
  props: NodeProps & { readonly nodes: readonly PrimitiveMenuTreeNode[] },
): ReactNode {
  const { handle, nodes, store, dismiss } = props;
  return createElement(
    Fragment,
    null,
    ...nodes.map((node) => {
      if (node.kind === "group") {
        return createElement(MenuGroupNode, { key: "group:" + node.key, handle, store, dismiss, node });
      }
      if (node.kind === "separator") {
        return createElement(MenuSeparatorNode, {
          key: "separator:" + node.key,
          handle,
          store,
          dismiss,
          node,
        });
      }
      return createElement(MenuItemNode, { key: "item:" + node.key, handle, store, dismiss, node });
    }),
  );
}

interface SubmenuPanelProps extends NodeProps {
  readonly panel: PrimitiveMenuPanelNode;
  readonly dismiss: (reason: DismissReason, event: Event) => boolean | void;
}

/**
 * One submenu panel: portalled, positioned beside its row, its own layer and its
 * own exit.
 *
 * The exit is reported back rather than owned: the kernel records that the panel
 * left the chain, `whenSettled` here decides when its animation is over, and
 * `endSubmenuExit` drops it from the tree.
 */
function SubmenuPanelNode(props: SubmenuPanelProps): ReactNode {
  const { handle, panel, store, dismiss } = props;
  const api = handle.instance.api as PrimitiveMenuApi;
  const element = useRef<HTMLElement | null>(null);
  const wait = useRef<(() => void) | null>(null);
  const ref = useCallback(
    (node: HTMLElement | null) => {
      element.current = node;
      if (node === null) {
        store.panels.delete(panel.key);
        return;
      }
      store.panels.set(panel.key, node);
    },
    [store, panel.key],
  );
  const context = useRef<KeyboardContext | null>(null);
  if (context.current === null) {
    context.current = {
      api,
      store,
      panelKey: panel.key,
      isRoot: false,
      panel: () => element.current,
    };
  }
  const handlers = useMemo(() => createPanelHandlers(() => context.current as KeyboardContext), []);

  usePanelRuntime(panel.key, store, {
    element: () => element.current,
    active: () => !panel.exiting,
    anchor: () => store.items.get(panel.key) ?? undefined,
    placement: () => MENU_SUBMENU_PLACEMENT,
    position: undefined,
    onDismiss: dismiss,
    handlers,
  });

  useIsomorphicLayoutEffect(() => {
    const node = element.current;
    if (!panel.exiting) {
      wait.current?.();
      wait.current = null;
      return;
    }
    if (node === null) {
      // A panel that left before its element existed has nothing to animate.
      api.endSubmenuExit(panel.key);
      return;
    }
    if (wait.current === null) {
      wait.current = whenSettled(node, () => {
        wait.current = null;
        api.endSubmenuExit(panel.key);
      });
    }
  });

  useIsomorphicLayoutEffect(() => {
    return () => {
      wait.current?.();
      wait.current = null;
    };
  }, []);

  return usePart(
    handle,
    "submenu",
    {
      ref,
      children: createElement(MenuNodes, {
        handle,
        nodes: panel.children,
        store,
        dismiss,
      }),
    },
    undefined,
    { index: panel.index, portal: true },
  );
}

// ---------------------------------------------------------------------------
// The root
// ---------------------------------------------------------------------------

function menuOptions(props: MenuProps, placement: Placement): Partial<PrimitiveMenuOptions> {
  const options: Record<string, unknown> = { items: props.items ?? [] };
  if (props.open !== undefined) options["open"] = props.open;
  if (props.defaultOpen !== undefined) options["defaultOpen"] = props.defaultOpen;
  if (props.anchor !== undefined) options["anchor"] = props.anchor;
  options["placement"] = placement;
  if (props.label !== undefined) options["label"] = props.label;
  if (props.onSelect !== undefined) options["onSelect"] = props.onSelect;
  if (props.onOpenChange !== undefined) options["onOpenChange"] = props.onOpenChange;
  if (props.contextTrigger !== undefined) options["contextTrigger"] = props.contextTrigger;
  if (props.closeOnSelect !== undefined) options["closeOnSelect"] = props.closeOnSelect;
  if (props.hoverDelay !== undefined) options["hoverDelay"] = props.hoverDelay;
  if (props.schedule !== undefined) options["schedule"] = props.schedule;
  return options as Partial<PrimitiveMenuOptions>;
}

export function Menu(props: MenuProps): ReactElement {
  const {
    open: _open,
    defaultOpen: _defaultOpen,
    anchor,
    items: _items,
    placement: placementProp,
    side,
    align,
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
    arrow,
    arrowPadding,
    container,
    label: _label,
    onSelect: _onSelect,
    onOpenChange: _onOpenChange,
    contextTrigger,
    closeOnSelect: _closeOnSelect,
    hoverDelay: _hoverDelay,
    schedule: _schedule,
    className,
    style,
    render,
    ref: hostRef,
    controller,
    ...element
  } = props;

  const resolved = resolvePlacement({
    placement: placementProp,
    side,
    align,
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
    defaultPlacement: "bottom-start",
  });
  const placement = resolved.placement;
  const rootPosition: PanelPosition = {
    offset: resolved.offset,
    alignOffset,
    padding: resolved.padding,
    boundary: resolved.boundary,
    arrow,
    arrowPadding,
  };

  const handle = usePrimitive(menuPrimitive, menuOptions(props, placement));
  const api = handle.api;
  useControllerAttach(controller, api);
  const state = handle.state as unknown as MenuPartState;

  const storeRef = useRef<MenuRuntimeStore | null>(null);
  if (storeRef.current === null) {
    storeRef.current = { items: new Map(), panels: new Map(), engines: new Map() };
  }
  const store = storeRef.current;

  const panelElement = useRef<HTMLElement | null>(null);
  const panelRef = useCallback(
    (node: HTMLElement | null) => {
      panelElement.current = node;
      if (node === null) {
        store.panels.delete(MENU_ROOT_KEY);
        return;
      }
      store.panels.set(MENU_ROOT_KEY, node);
    },
    [store],
  );
  const rootRef = useMemo(() => mergeRefs<HTMLElement>(panelRef, hostRef), [panelRef, hostRef]);

  // The anchor a context gesture synthesized, or the host's own.
  const contextAnchor = useRef<Element | null>(null);
  const surfaceElement = useRef<HTMLElement | null>(null);
  const surfaceWritten = useRef<Map<string, string | null> | null>(null);
  const surfaceRelease = useRef<(() => void) | null>(null);

  const live = useRef({
    api,
    anchor,
    placement,
    surface: null as HTMLElement | null,
    store,
  });
  live.current = {
    api,
    anchor,
    placement,
    surface: surfaceElement.current,
    store,
  };

  const rootDismiss = useMemo(
    () =>
      (reason: DismissReason, event: Event): boolean => {
        const current = live.current;
        if (reason === "escape-key") {
          current.api.close();
          return true;
        }
        if (isInsideMenu(event.target, current.store, current.anchor?.(), current.surface)) {
          // The trigger's press is the host's; closing here would make the same
          // click toggle the panel back open. The context area is the same deal
          // for a context open: a right-click there moves the panel.
          return false;
        }
        current.api.close();
        return true;
      },
    [],
  );

  const submenuDismiss = useMemo(
    () =>
      (reason: DismissReason, event: Event): boolean => {
        const current = live.current;
        if (reason === "escape-key") {
          current.api.closeSubmenu();
          return true;
        }
        if (isInsideMenu(event.target, current.store, current.anchor?.(), current.surface)) {
          current.api.closeSubmenu();
          return false;
        }
        current.api.close();
        return true;
      },
    [],
  );

  const rootContext = useRef<KeyboardContext | null>(null);
  if (rootContext.current === null) {
    rootContext.current = {
      api,
      store,
      panelKey: MENU_ROOT_KEY,
      isRoot: true,
      panel: () => panelElement.current,
    };
  }
  const rootHandlers = useMemo(
    () => createPanelHandlers(() => rootContext.current as KeyboardContext),
    [],
  );

  const rootRuntime = usePanelRuntime(MENU_ROOT_KEY, store, {
    element: () => panelElement.current,
    active: () => state.open,
    anchor: () => contextAnchor.current ?? anchor?.(),
    placement: () => placement,
    position: rootPosition,
    onDismiss: rootDismiss,
    handlers: rootHandlers,
  });

  // The entry/exit phase: the observer owns the timing, the kernel owns the
  // attributes those phases become.
  const presence = useRef<{ element: HTMLElement; presence: LayerPresence } | null>(null);
  useIsomorphicLayoutEffect(() => {
    const node = panelElement.current;
    if (node === null) {
      presence.current?.presence.stop();
      presence.current = null;
      return;
    }
    let current = presence.current;
    if (current === null || current.element !== node) {
      current?.presence.stop();
      current = {
        element: node,
        presence: bindLayerPresence(node, {
          isOpen: api.isOpen,
          phase: (next) => api.setPhase(next),
        }),
      };
      presence.current = current;
    }
    current.presence.update();
  });

  useIsomorphicLayoutEffect(() => {
    return () => {
      presence.current?.presence.stop();
      presence.current = null;
    };
  }, []);

  // The focus the kernel asked for: a panel's first enabled row, or the row that
  // opened the submenu that just closed.
  useIsomorphicLayoutEffect(() => {
    const target: PrimitiveMenuFocusTarget | undefined = targetOf(handle);
    if (target === undefined) {
      return;
    }
    if (target.kind === "item") {
      const item = store.items.get(target.key);
      if (item === undefined) {
        if (!api.isOpen()) {
          api.clearPendingFocus(target);
        }
        return;
      }
      item.focus();
      api.clearPendingFocus(target);
      return;
    }
    const panel = target.key === MENU_ROOT_KEY
      ? panelElement.current
      : store.panels.get(target.key) ?? null;
    if (panel === null) {
      if (!api.isOpen()) {
        api.clearPendingFocus(target);
      }
      return;
    }
    const engine = store.engines.get(target.key);
    const index = enabledIndex(panel);
    if (index < 0) {
      // The request and the rows can land in different commits: a controlled
      // `open` arrives after the render that first asked for focus, so the
      // panel is empty here and its rows only exist on the next pass. The
      // request stays pending until there is something to focus, or until the
      // menu closes (which clears it).
      if (!api.isOpen()) {
        api.clearPendingFocus(target);
      }
      return;
    }
    if (engine !== undefined) {
      engine.focus(index);
    } else {
      panel.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)[index]?.focus();
    }
    api.clearPendingFocus(target);
  });

  // A closed menu has nothing left to position, and the point a context open was
  // anchored to belongs to that open: the marker goes with it.
  const wasOpen = useRef(false);
  useIsomorphicLayoutEffect(() => {
    const now = api.isOpen();
    if (wasOpen.current && !now) {
      const marker = contextAnchor.current;
      if (marker !== null && marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        marker.remove();
      }
      contextAnchor.current = null;
    }
    wasOpen.current = now;
    if (now && !state.contextOpen && contextAnchor.current !== null) {
      // A host-driven open replaces whatever surface asked before: the panel
      // belongs to the host's anchor again.
      const marker = contextAnchor.current;
      if (marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        marker.remove();
      }
      contextAnchor.current = null;
    }
  });

  // The context area: the host's element, its three gestures, its two
  // attributes, and the release that puts everything back.
  const surfaceAction = useRef<SurfaceAction>({ openFromContext: () => {} });
  surfaceAction.current = {
    openFromContext(next: Element): void {
      api.cancel();
      const previous = contextAnchor.current;
      if (previous !== null && previous !== next && previous.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        previous.remove();
      }
      contextAnchor.current = next;
      if (api.isOpen()) {
        rootRuntime.resync();
        return;
      }
      api.open("context-menu");
    },
  };

  useIsomorphicLayoutEffect(() => {
    const next = contextTrigger?.() ?? null;
    if (next !== surfaceElement.current) {
      surfaceRelease.current?.();
      surfaceRelease.current = null;
      surfaceElement.current = next;
      surfaceWritten.current = next === null ? null : new Map<string, string | null>();
      if (next !== null) {
        surfaceRelease.current = bindSurface(
          next,
          surfaceAction,
          () => pointAnchor(next.ownerDocument, contextAnchor.current as HTMLElement | null),
          surfaceWritten.current ?? new Map<string, string | null>(),
        );
      }
    }
    const current = surfaceElement.current;
    const written = surfaceWritten.current;
    if (current !== null && written !== null) {
      writeSurface(current, written, {
        // The reference's part hook and the state its stylesheet paints.
        "data-slot": "menu-context-trigger",
        "data-state": api.isOpen() && contextAnchor.current !== null ? "open" : "closed",
      });
    }
  });

  useIsomorphicLayoutEffect(() => {
    return () => {
      surfaceRelease.current?.();
      surfaceRelease.current = null;
      const marker = contextAnchor.current;
      if (marker !== null && marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        marker.remove();
      }
      contextAnchor.current = null;
      api.cancel();
    };
  }, []);

  const children = state.showing === true
    ? createElement(MenuNodes, {
        handle: handle as unknown as MenuHandleInternals,
        nodes: api.nodes(),
        store,
        dismiss: submenuDismiss,
      })
    : null;

  const containerElement =
    typeof container === "function" ? container() : container;

  return createElement(
    PortalTargetProvider,
    { container: containerElement },
    usePart(
      handle as unknown as MenuHandleInternals,
      "root",
      {
        ...element,
        className,
        style: { ...BASE_STYLE, ...(style ?? {}) },
        ref: rootRef,
        children,
      },
      render as never,
      { portal: true, portalTarget: containerElement },
    ),
  );
}

Menu.displayName = "menu";

/** A controller for a `Menu`: its api (`open`, `close`, `openAt`, ...), once it is mounted. */
export function createMenuController(): Controller<PrimitiveMenuApi> {
  return createController<PrimitiveMenuApi>();
}

/** The focus request the kernel is holding, if any. */
function targetOf(handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>): PrimitiveMenuFocusTarget | undefined {
  const state = handle.instance.get() as { pendingFocus?: PrimitiveMenuFocusTarget | undefined };
  return state.pendingFocus;
}

export {
  MenuRoot,
  MenuItem,
  MenuIndicator,
  MenuIcon,
  MenuArrow,
  MenuLabel,
} from "./menu-parts";
export type { MenuRootProps } from "./menu-parts";
