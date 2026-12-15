// The React adapter for the menu primitive, under the compound `Menu`,
// `ContextMenu` and `TriggerMenu`.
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
//   margins against the host's anchor (or the point a context gesture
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
// Internal: not exported from any public subpath.

import { createElement, Fragment, useContext, useRef, useSyncExternalStore } from "react";
import { formatShortcut } from "@bevelo/shortcuts";
import type { ShortcutPlatform } from "@bevelo/shortcuts";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { MenuHostsContext } from "./menu-rows";
import type { MenuItemState, MenuRowHost } from "./menu-rows";
import { resolvePlacement } from "@bevelo/core";
import type {
  ChangeDetails,
  Child,
  LayerPhase,
  PopupPlacement,
  PopupPlacementProps,
  PositionAnchor,
  Schedule,
} from "@bevelo/core";
import { menuPrimitive } from "@bevelo/core/primitives/menu";
import type {
  PrimitiveMenuApi,
  PrimitiveMenuCommandNode,
  PrimitiveMenuGroupNode,
  PrimitiveMenuItem,
  PrimitiveMenuOptions,
  PrimitiveMenuPanelNode,
  PrimitiveMenuSeparatorNode,
  PrimitiveMenuTreeNode,
} from "@bevelo/core/primitives/menu";
import type { PanelPosition } from "@bevelo/core/bindings/menu-panel";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { PortalTargetProvider } from "./portal-context";
import { renderElement } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";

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
  /** The anchor element, rectangle, point or selector; read again on every reposition. */
  anchor?: PositionAnchor | undefined;
  /** Commands, separators, groups and submenus. */
  items?: readonly PrimitiveMenuItem[] | undefined;
  /** Preferred side for the root panel; flips when there is no room. `side`/`align` compose into this. */
  placement?: PopupPlacement | undefined;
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
  /** Asked when an item is chosen, before it toggles or the panel closes.
   * `details.cancel()` refuses the choice. */
  onBeforeSelect?: ((id: string, details: ChangeDetails<"select">) => void) | undefined;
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
  /** Which row the next open focuses: the first, the last, or `panel` for the
   * panel itself with no row highlighted. */
  focusOnOpen?: "first" | "last" | "panel" | undefined;
  /** Whether the root panel's arrows wrap at the ends. */
  loop?: boolean | undefined;
  /** What the open menu keeps from the page: nothing, a press outside it
   * (`"pointer"`), or everything (`true`). */
  modal?: boolean | "pointer" | undefined;
  /** Panels against their anchor, or as sheets at the bottom of the screen. */
  presentation?: "popover" | "sheet" | undefined;
  /** Renders the root panel where it is written, inside the host's own surface. */
  inline?: boolean | undefined;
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

/** Where the panel sits before the engine places it. */
const BASE_STYLE: CSSProperties = { position: "fixed", left: "0", top: "0" };

/** A panel presented as a sheet: the full width of the screen, at its bottom. */
const SHEET_STYLE: CSSProperties = {
  position: "fixed",
  inset: "auto 0 0 0",
  boxSizing: "border-box",
  width: "100%",
  maxWidth: "none",
  maxHeight: "85dvh",
  margin: 0,
  overflowY: "auto",
};

interface NodeProps {
  readonly handle: MenuHandleInternals;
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

/** A part's attributes, class and style, as `usePart` takes them. */
function hostProps(host: MenuRowHost | undefined): Record<string, unknown> {
  if (host === undefined) return {};
  return {
    ...host.attrs,
    ...(host.className === undefined ? {} : { className: host.className }),
    ...(host.style === undefined ? {} : { style: host.style }),
  };
}

/**
 * A row's render and class functions, and the subscription behind them. The
 * highlight moves without a render, so only a row whose functions have read
 * `state.highlighted` renders again when it changes.
 */
function useRowHost(
  handle: MenuHandleInternals,
  index: number,
  host: MenuRowHost | undefined,
): {
  readonly props: Record<string, unknown>;
  readonly render: RenderProp<PartElementProps<MenuItemState>, MenuItemState> | undefined;
} {
  const reads = useRef(false);
  const highlighted = (): boolean => handle.part("item", { index })?.state["highlighted"] === true;
  useSyncExternalStore(
    handle.instance.subscribeLive,
    () => reads.current && highlighted(),
    () => false,
  );
  const tracked = (state: MenuItemState): MenuItemState => ({
    kind: state.kind,
    disabled: state.disabled,
    checked: state.checked,
    expanded: state.expanded,
    get highlighted() {
      reads.current = true;
      return highlighted();
    },
  });
  const props = hostProps(host);
  const className = host?.className;
  if (typeof className === "function") {
    props["className"] = (state: MenuItemState) => className(tracked(state));
  }
  const render = host?.render;
  return {
    props,
    render:
      render === undefined
        ? undefined
        : (element: PartElementProps<MenuItemState>, state: MenuItemState) =>
            renderElement("div", element, render, tracked(state)),
  };
}

function MenuSeparatorNode(props: NodeProps & { readonly node: PrimitiveMenuSeparatorNode }): ReactNode {
  const host = useContext(MenuHostsContext)?.rows.get(props.node.path.at(-1) ?? "");
  return usePart(
    props.handle,
    "separator",
    hostProps(host),
    undefined,
    { index: props.node.index },
  );
}

function MenuGroupNode(props: NodeProps & { readonly node: PrimitiveMenuGroupNode }): ReactNode {
  const { handle, node } = props;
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
    createElement(MenuNodes, { key: "children", handle, nodes: node.children }),
  );
  const host = useContext(MenuHostsContext)?.rows.get(node.item.id);
  return usePart(handle, "group", { ...hostProps(host), children }, undefined, { index: node.index });
}

const noSubscription = (): (() => void) => () => {};
const clientPlatform = (): ShortcutPlatform =>
  typeof navigator !== "undefined" &&
  /mac|iphone|ipad|ipod/iu.test(
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
      navigator.platform ??
      navigator.userAgent,
  )
    ? "mac"
    : "other";
const serverPlatform = (): ShortcutPlatform => "other";

function MenuItemNode(props: NodeProps & { readonly node: PrimitiveMenuCommandNode }): ReactNode {
  const { handle, node } = props;
  // A server renders other platforms' hint; the client switches after hydrating.
  const platform = useSyncExternalStore(noSubscription, clientPlatform, serverPlatform);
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
  const host = useContext(MenuHostsContext)?.rows.get(node.item.id);
  const row = useRowHost(handle, node.index, host);
  const customIcon = host?.icon;
  const icon = node.item.icon;
  if (customIcon !== undefined) {
    children.push(
      createElement(
        MenuPart,
        { key: "icon", handle, name: "icon", index: node.index },
        customIcon,
      ),
    );
  } else if (icon !== undefined && icon.length > 0) {
    children.push(
      createElement(
        MenuPart,
        { key: "icon", handle, name: "icon", index: node.index },
        descriptionNodes(icon as readonly Child[]),
      ),
    );
  }
  children.push(createElement("span", { key: "label", "data-menu-label": "" }, host?.content ?? node.item.label));
  if ((node.item.shortcut ?? "") !== "") {
    children.push(
      createElement(
        MenuPart,
        { key: "shortcut", handle, name: "shortcut", index: node.index },
        formatShortcut(node.item.shortcut ?? "", { platform }),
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
          panel: node.panel,
        }),
      );
    }
  }
  return usePart(handle, "item", { ...row.props, children }, row.render, { index: node.index });
}

function MenuNodes(
  props: NodeProps & { readonly nodes: readonly PrimitiveMenuTreeNode[] },
): ReactNode {
  const { handle, nodes } = props;
  return createElement(
    Fragment,
    null,
    ...nodes.map((node) => {
      if (node.kind === "group") {
        return createElement(MenuGroupNode, { key: "group:" + node.key, handle, node });
      }
      if (node.kind === "separator") {
        return createElement(MenuSeparatorNode, {
          key: "separator:" + node.key,
          handle,
          node,
        });
      }
      return createElement(MenuItemNode, { key: "item:" + node.key, handle, node });
    }),
  );
}

interface SubmenuPanelProps extends NodeProps {
  readonly panel: PrimitiveMenuPanelNode;
}

/**
 * One submenu panel: portalled, its rows inside. Its positioning, dismissal,
 * focus and exit are the slot binding's, in core.
 */
function SubmenuPanelNode(props: SubmenuPanelProps): ReactNode {
  const { handle, panel } = props;
  const host = useContext(MenuHostsContext)?.panels.get(panel.path.at(-1) ?? "");
  const sheet = (handle.instance.options() as PrimitiveMenuOptions).presentation === "sheet";
  return usePart(
    handle,
    "submenu",
    {
      ...hostProps(host),
      ...(sheet ? { style: { ...SHEET_STYLE, ...host?.style } } : {}),
      children: createElement(MenuNodes, {
        handle,
        nodes: panel.children,
      }),
    },
    undefined,
    { index: panel.index, portal: true },
  );
}

// ---------------------------------------------------------------------------
// The root
// ---------------------------------------------------------------------------

const EMPTY_ITEMS: readonly never[] = [];

function menuOptions(props: MenuProps, placement: PopupPlacement, position: () => PanelPosition): Partial<PrimitiveMenuOptions> {
  const options: Record<string, unknown> = { items: props.items ?? EMPTY_ITEMS, position };
  if (props.open !== undefined) options["open"] = props.open;
  if (props.defaultOpen !== undefined) options["defaultOpen"] = props.defaultOpen;
  if (props.anchor !== undefined) options["anchor"] = props.anchor;
  options["placement"] = placement;
  if (props.label !== undefined) options["label"] = props.label;
  if (props.onBeforeSelect !== undefined) options["onBeforeSelect"] = props.onBeforeSelect;
  if (props.onSelect !== undefined) options["onSelect"] = props.onSelect;
  if (props.onOpenChange !== undefined) options["onOpenChange"] = props.onOpenChange;
  if (props.contextTrigger !== undefined) options["contextTrigger"] = props.contextTrigger;
  if (props.closeOnSelect !== undefined) options["closeOnSelect"] = props.closeOnSelect;
  if (props.focusOnOpen !== undefined) options["focusOnOpen"] = props.focusOnOpen;
  if (props.inline !== undefined) options["inline"] = props.inline;
  if (props.loop !== undefined) options["loop"] = props.loop;
  if (props.modal !== undefined) options["modal"] = props.modal;
  if (props.presentation !== undefined) options["presentation"] = props.presentation;
  if (props.hoverDelay !== undefined) options["hoverDelay"] = props.hoverDelay;
  if (props.schedule !== undefined) options["schedule"] = props.schedule;
  return options as Partial<PrimitiveMenuOptions>;
}

export function Menu(props: MenuProps): ReactElement {
  const {
    open: _open,
    defaultOpen: _defaultOpen,
    anchor: _anchor,
    items: _items,
    placement: placementProp,
    side,
    align,
    offset,
    alignOffset,
    padding,
    boundary,
    arrow,
    arrowPadding,
    container,
    label: _label,
    onBeforeSelect: _onBeforeSelect,
    onSelect: _onSelect,
    onOpenChange: _onOpenChange,
    contextTrigger: _contextTrigger,
    closeOnSelect: _closeOnSelect,
    focusOnOpen: _focusOnOpen,
    loop: _loop,
    modal: _modal,
    presentation,
    inline,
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
    offset,
    alignOffset,
    padding,
    boundary,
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

  // The thunk matters, not laziness: the kernel's payload diff exempts function
  // identities, and a plain object here would read as a fresh change every render.
  const handle = usePrimitive(menuPrimitive, menuOptions(props, placement, () => rootPosition));
  const api = handle.api;
  useControllerAttach(controller, api);
  const state = handle.state as unknown as MenuPartState;

  const children = state.showing === true
    ? createElement(MenuNodes, {
        handle: handle as unknown as MenuHandleInternals,
        nodes: api.nodes(),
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
        style: inline === true ? style : { ...(presentation === "sheet" ? SHEET_STYLE : BASE_STYLE), ...style },
        ...(hostRef === undefined ? {} : { ref: hostRef }),
        children,
      },
      render,
      { portal: inline !== true, portalTarget: containerElement },
    ),
  );
}

Menu.displayName = "menu";

/** A controller for a `Menu`: its api (`open`, `close`, `openAt`, ...), once it is mounted. */
export function createMenuController(): Controller<PrimitiveMenuApi> {
  return createController<PrimitiveMenuApi>();
}
