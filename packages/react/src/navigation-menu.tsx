/**
 * @stable
 */
import { Fragment, createContext, createElement, isValidElement, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { resolvePlacement } from "@bevelo/core";
import type {
  ChangeDetails,
  Child,
  Placement,
  PopupPlacementProps,
} from "@bevelo/core";
import {
  navigationMenuPrimitive,
  type NavigationMenuItem as NavigationMenuItemData,
  type PrimitiveNavigationMenuApi,
  type PrimitiveNavigationMenuOrientation,
} from "@bevelo/core/primitives/navigation-menu";
import { descriptionNodes } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { PortalTargetProvider } from "./portal-context";
import { renderElement, useIsomorphicLayoutEffect, type PartElementProps, type PrimitiveState, type RenderProp } from "./primitive";
import * as NavigationParts from "./navigation-menu-parts";
import { nodeText } from "./compound-helpers";
import { useAnnounce, useCollection, useCollectionItem, usePresence } from "./compound-registry";
import type { RegisterEntry } from "./compound-registry";

// The headless path for the navigation menu.
//
// `navigationMenuPrimitive` owns the open value, the hover intent, the roving tab
// stop, the keyboard contract and every attribute. Core's slot bindings own the
// elements' behavior: focus movement, the shared viewport's positioning and
// measurement, the indicator, the resize observation. This file owns the
// elements' content.
//
// Two structural choices are worth naming:
//
// - **Panels live inside the viewport.** React owns these nodes, so moving a
//   panel out from under its parent into a shared viewport would break removal.
//   The viewport is therefore the one positioned box and every panel renders
//   inside it: hidden while closed, the open one the only visible child. Every
//   panel exists so `aria-controls` always resolves, and content is only rendered
//   while open, so a closed panel holds nothing focusable. A closed viewport is
//   therefore not empty — it contains its hidden panels.
// - **Focus is a request, not a call.** The primitive records which element to
//   focus (`focusToken`/`focusTarget`); an effect here performs it, so the
//   keyboard path (`ArrowDown` opens and moves into the panel, Escape closes and
//   returns to the trigger) works from real nodes without the kernel knowing one.
//
// The parts surface (./navigation-menu-parts) places only the primitive's
// elements: the kernel has no default content, so a composed host renders the
// trigger inside an item and the panel's content itself.

/** The root part's state, as a render function sees it. */
interface NavigationPartState {
  readonly openId: string | undefined;
  readonly orientation: PrimitiveNavigationMenuOrientation;
  readonly open: boolean;
}

export type NavigationMenuProps = PopupPlacementProps & {
  /** The sections of the bar, in order. */
  items?: readonly NavigationMenuItemData[] | undefined;
  children?: ReactNode;
  /** Which axis the bar lies on; also which arrow pair moves. */
  orientation?: PrimitiveNavigationMenuOrientation | undefined;
  /** Preferred side of an open panel; flips when there is no room. `side`/`align` compose into this. */
  placement?: Placement | undefined;
  /** Gap between the trigger and the panel, in pixels. */
  offset?: number | undefined;
  /**
   * Distance kept between the arrow and the panel's corners when the arrow
   * would otherwise point outside the panel.
   */
  arrowPadding?: number | undefined;
  /**
   * The element portalled content inside the bar renders into. Defaults to the
   * layer root; supply one to render inside a shadow root, an iframe or a
   * stacking context.
   */
  container?: HTMLElement | DocumentFragment | null | (() => HTMLElement | DocumentFragment | null | undefined) | undefined;
  /** The arrow element, positioned along the panel's anchor-facing edge. */
  arrow?: (() => HTMLElement | undefined) | undefined;
  /** Accessible name of the navigation landmark. */
  label?: string | undefined;
  /** The host's value. A present value makes the panel controlled. */
  openId?: string | undefined;
  /** Reported whenever the open section changes; undefined for closed. */
  onOpenChange?:
    | ((id: string | undefined, details: ChangeDetails<string>) => void)
    | undefined;
  /** How long a hover waits before a panel opens, in milliseconds. */
  hoverDelay?: number | undefined;
  /** The clock hover intent runs on. Defaults to setTimeout. */
  schedule?: ((run: () => void, delayMs: number) => { cancel(): void }) | undefined;
  /** Id prefix for the bar's buttons and panels. */
  id?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<NavigationPartState>, NavigationPartState> | undefined;
  /** Receives the root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives `open()`, `close()` and the rest of the bar's api while mounted. */
  controller?: Controller<PrimitiveNavigationMenuApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** One shared empty list: the kernel compares options by identity. */
const EMPTY_ITEMS: readonly NavigationMenuItemData[] = [];
const EMPTY_PANELS: ReadonlyMap<string, ReactNode> = new Map();

interface TriggerProps {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly item: NavigationMenuItemData;
}

/** One section: its row and its trigger. */
function NavigationTrigger(props: TriggerProps): ReactNode {
  const { handle, index, item } = props;
  const address = { index };
  const trigger = usePart(
    handle,
    "trigger",
    { children: item.label },
    undefined,
    address,
  );
  return usePart(handle, "item", { children: trigger }, undefined, address);
}

interface PanelProps {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly item: NavigationMenuItemData;
  readonly open: boolean;
}

/** One panel. Closed panels stay mounted (and hidden) so aria-controls resolves;
 * their content is only rendered while open. */
function NavigationPanel(props: PanelProps): ReactNode {
  const { handle, index, item, open } = props;
  return usePart(
    handle,
    "panel",
    {
      children: open ? descriptionNodes(item.content as readonly Child[] | undefined) : undefined,
    },
    undefined,
    { index },
  );
}

/**
 * A bar of section triggers, each opening a page-level panel.
 */
interface NavCompoundScope {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly openId: string | undefined;
  readonly items: readonly NavigationMenuItemData[];
  /** Panel content by item id: the walk's, then what wrapped items' content parts set. */
  readonly panels: ReadonlyMap<string, ReactNode>;
  readonly walkedPanels: ReadonlyMap<string, ReactNode>;
  readonly setPanel: (id: string, content: ReactNode) => () => void;
  readonly register: RegisterEntry<NavEntry>;
  /** The host's viewport announces itself here, so the root drops its default one. */
  readonly announceViewport: () => () => void;
  /** The host viewport's placement props, read when the open panel is positioned. */
  readonly viewportPlacement: { current: PopupPlacementProps | undefined };
}
const NavCompoundContext = createContext<NavCompoundScope | null>(null);
const NavItemIndexContext = createContext<number | null>(null);
const NavItemValueContext = createContext<string | undefined>(undefined);

/** An item as the collection registry sees it. */
interface NavEntry {
  readonly value: string;
  readonly label: string;
}

/** An item's label (its trigger's or link's text) and its content part's children. */
function readNavItem(id: string, children: ReactNode): { label: string; content: ReactNode; hasContent: boolean } {
  let label = id;
  let content: ReactNode = null;
  let hasContent = false;
  const walkItem = (inner: ReactNode): void => {
    if (Array.isArray(inner)) {
      for (const k of inner) walkItem(k as ReactNode);
      return;
    }
    if (!isValidElement(inner)) return;
    const innerEl = inner as ReactElement<Record<string, unknown>>;
    if (innerEl.type === NavigationMenuTrigger || innerEl.type === NavigationMenuLink) {
      label = nodeText(innerEl.props["children"] as ReactNode) || id;
    } else if (innerEl.type === NavigationMenuContent) {
      hasContent = true;
      content = navContent(innerEl.props["children"]);
    } else if (innerEl.props["children"] !== undefined) {
      walkItem(innerEl.props["children"] as ReactNode);
    }
  };
  walkItem(children);
  return { label, content, hasContent };
}

function navContent(raw: unknown): ReactNode {
  return typeof raw === "function"
    ? (raw as (state: { readonly motion?: string | undefined }) => ReactNode)({ motion: undefined })
    : (raw as ReactNode);
}

function extractNavCompound(children: ReactNode): {
  items: NavigationMenuItemData[];
  panels: Map<string, ReactNode>;
  isCompound: boolean;
  hasViewport: boolean;
} {
  const items: NavigationMenuItemData[] = [];
  const panels = new Map<string, ReactNode>();
  let isCompound = false;
  let hasViewport = false;
  const walk = (node: ReactNode): void => {
    if (Array.isArray(node)) {
      for (const c of node) walk(c as ReactNode);
      return;
    }
    if (!isValidElement(node)) return;
    const el = node as ReactElement<Record<string, unknown>>;
    if (el.type === Fragment || el.type === NavigationMenuList) {
      if (el.type === NavigationMenuList) isCompound = true;
      walk(el.props["children"] as ReactNode);
      return;
    }
    if (el.type === NavigationMenuViewport) {
      isCompound = true;
      hasViewport = true;
      return;
    }
    if (el.type === NavigationMenuItem) {
      isCompound = true;
      const idx = items.length;
      const id =
        typeof el.props["value"] === "string" && el.props["value"] !== ""
          ? el.props["value"]
          : `nav-${idx}`;
      const read = readNavItem(id, el.props["children"] as ReactNode);
      if (read.hasContent) panels.set(id, read.content);
      items.push({ id, label: read.label });
    }
  };
  walk(children);
  return { items, panels, isCompound, hasViewport };
}

function NavPanelSlot({
  handle,
  index,
  open,
  children,
}: {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly open: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return usePart(
    handle,
    "panel",
    { children: open ? children : undefined },
    undefined,
    { index },
  );
}

export function NavigationMenu(props: NavigationMenuProps): ReactElement {
  const {
    items: itemsProp,
    children,
    orientation = "horizontal",
    placement: placementProp,
    offset: offsetProp,
    side,
    align,
    alignOffset,
    padding,
    boundary,
    arrow,
    arrowPadding,
    container,
    label = "Navigation",
    openId,
    onOpenChange,
    hoverDelay,
    schedule,
    id,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const extracted = useMemo(
    () => (itemsProp === undefined && children !== undefined ? extractNavCompound(children) : null),
    [itemsProp, children],
  );
  const walkedEntries = useMemo(
    () => (extracted?.items ?? EMPTY_ITEMS).map((item): NavEntry => ({ value: item.id, label: item.label })),
    [extracted],
  );
  const collection = useCollection(walkedEntries);
  const registeredItems = collection.items;
  const compoundItems = useMemo(
    () =>
      registeredItems === walkedEntries
        ? (extracted?.items ?? EMPTY_ITEMS)
        : registeredItems.map((entry): NavigationMenuItemData => ({ id: entry.value, label: entry.label })),
    [registeredItems, walkedEntries, extracted],
  );
  const items = itemsProp ?? compoundItems;
  const isCompound = extracted !== null;
  const [setPanels, setSetPanels] = useState<ReadonlyMap<string, ReactNode>>(EMPTY_PANELS);
  const setPanel = useCallback((panelId: string, content: ReactNode) => {
    setSetPanels((current) => new Map(current).set(panelId, content));
    return () =>
      setSetPanels((current) => {
        const next = new Map(current);
        next.delete(panelId);
        return next;
      });
  }, []);
  const panels = useMemo(() => {
    const walked = extracted?.panels ?? EMPTY_PANELS;
    if (setPanels.size === 0) return walked;
    const merged = new Map(walked);
    for (const [key, content] of setPanels) merged.set(key, content);
    return merged;
  }, [extracted, setPanels]);
  const viewportPresence = usePresence();
  const viewportPlacement = useRef<PopupPlacementProps | undefined>(undefined);

  // The host's viewport props win over the root's, prop by prop.
  const resolvePosition = () => {
    const fromViewport = viewportPlacement.current ?? {};
    const resolved = resolvePlacement({
      placement: placementProp,
      side: fromViewport.side ?? side,
      align: fromViewport.align ?? align,
      offset: fromViewport.offset ?? offsetProp,
      alignOffset: fromViewport.alignOffset ?? alignOffset,
      padding: fromViewport.padding ?? padding,
      boundary: fromViewport.boundary ?? boundary,
      defaultPlacement: "bottom-start",
      defaultOffset: 8,
    });
    return {
      placement: resolved.placement,
      offset: resolved.offset ?? 8,
      alignOffset: resolved.alignOffset,
      padding: resolved.padding,
      boundary: resolved.boundary,
      arrow,
      arrowPadding,
    };
  };

  const handle = usePrimitive(navigationMenuPrimitive, {
    items,
    orientation,
    label,
    ...(openId === undefined ? {} : { openId }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
    ...(hoverDelay === undefined ? {} : { hoverDelay }),
    ...(schedule === undefined ? {} : { schedule }),
    ...(id === undefined ? {} : { id }),
    position: resolvePosition,
  });
  const api = handle.api;
  useControllerAttach(controller, api);
  const loose = handle as unknown as HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  const open = api.visibleOpenId();
  const rawContainer = typeof container === "function" ? container() : container;
  const containerElement = rawContainer ?? undefined;

  if (isCompound) {
    const scope: NavCompoundScope = {
      handle: loose,
      openId: open,
      items,
      panels,
      walkedPanels: extracted?.panels ?? EMPTY_PANELS,
      setPanel,
      register: collection.register,
      announceViewport: viewportPresence.announce,
      viewportPlacement,
    };
    return createElement(
      PortalTargetProvider,
      { container: containerElement },
      createElement(
        NavCompoundContext.Provider,
        { value: scope },
        usePart<NavigationPartState>(
          loose,
          "root",
          {
            ...element,
            className,
            style,
            ref,
            children: createElement(
              Fragment,
              null,
              children,
              extracted?.hasViewport === true || viewportPresence.present
                ? null
                : createElement(NavViewport, { scope, host: false }),
            ),
          },
          render as never,
        ),
      ),
    ) as ReactElement;
  }

  const rows = items.map((item, index) =>
    createElement(NavigationTrigger, {
      key: "item:" + item.id,
      handle: loose,
      index,
      item,
    }),
  );

  const panelNodes = items.map((item, index) =>
    createElement(NavigationPanel, {
      key: "panel:" + item.id,
      handle: loose,
      index,
      item,
      open: item.id === open,
    }),
  );

  const list = usePart(loose, "list", { children: rows });
  const indicator = usePart(loose, "indicator", {});
  const viewport = usePart(loose, "viewport", {
    children: createElement(Fragment, null, ...panelNodes),
  });

  return createElement(
    PortalTargetProvider,
    { container: containerElement },
    usePart<NavigationPartState>(
      loose,
      "root",
      {
        ...element,
        className,
        style,
        ref,
        children: createElement(Fragment, null, list, indicator, viewport),
      },
      render as never,
    ),
  ) as ReactElement;
}

NavigationMenu.displayName = "NavigationMenu";

/** A controller for a `NavigationMenu`: its api (`open`, `close`, ...), once it is mounted. */
export function createNavigationMenuController(): Controller<PrimitiveNavigationMenuApi> {
  return createController<PrimitiveNavigationMenuApi>();
}

export function NavigationMenuList({
  children,
  ...rest
}: ComponentPropsWithoutRef<"ul">): ReactNode {
  const scope = useContext(NavCompoundContext);
  if (scope === null) return createElement("ul", rest, children);
  return usePart(scope.handle, "list", { ...rest, children });
}

export function NavigationMenuItem({
  value,
  children,
  ...rest
}: ComponentPropsWithoutRef<"li"> & { readonly value?: string | undefined }): ReactNode {
  const scope = useContext(NavCompoundContext);
  // An item without a value is known by its position in the walk only.
  const itemRef = useCollectionItem(
    value === undefined ? undefined : scope?.register,
    { value: value ?? "", label: readNavItem(value ?? "", children).label },
  );
  if (scope === null) {
    return NavigationParts.NavigationMenuItemPart({ children, ...rest } as never);
  }
  const found = value === undefined ? 0 : scope.items.findIndex((it) => it.id === value);
  // Until the root has this item's registration it has no index; a hidden
  // marker holds its place in document order.
  if (found === -1) return createElement("li", { ref: itemRef, hidden: true });
  return createElement(
    NavItemValueContext.Provider,
    { value },
    createElement(
      NavItemIndexContext.Provider,
      { value: found },
      createElement(NavItemPart, { handle: scope.handle, index: found, host: { ...rest, ref: itemRef, children } }),
    ),
  );
}

export function NavigationMenuTrigger({
  disabled = false,
  render,
  children,
  ...rest
}: ComponentPropsWithoutRef<"button"> & {
  readonly disabled?: boolean | undefined;
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
}): ReactNode {
  const scope = useContext(NavCompoundContext);
  const index = useContext(NavItemIndexContext) ?? 0;
  if (scope === null) {
    return renderElement(
      "button",
      {
        type: "button",
        disabled,
        ...(disabled ? { "aria-disabled": "true", "data-disabled": "" } : {}),
        ...rest,
        ...(children === undefined ? {} : { children }),
      },
      render as never,
    );
  }
  return usePart(
    scope.handle,
    "trigger",
    {
      ...rest,
      ...(disabled ? { disabled: true, "aria-disabled": "true", "data-disabled": "" } : {}),
      ...(children === undefined ? {} : { children }),
    },
    render as never,
    { index },
  );
}

/** An item part as its own component, so an item that has no index yet calls no part hooks. */
function NavItemPart(props: {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly host: Record<string, unknown>;
}): ReactNode {
  return usePart(props.handle, "item", props.host, undefined, { index: props.index });
}

/**
 * An item's panel content. It renders inside the menu's viewport while its
 * item is open; the root reads it from its children, and content the root
 * cannot see (an item inside another component) hands itself over on mount.
 */
export function NavigationMenuContent(props: {
  readonly children?: ReactNode | ((state: { readonly motion?: string | undefined }) => ReactNode);
}): ReactNode {
  const scope = useContext(NavCompoundContext);
  const id = useContext(NavItemValueContext);
  const walked = scope === null || id === undefined || scope.walkedPanels.has(id);
  const setPanel = scope?.setPanel;
  const { children } = props;
  useIsomorphicLayoutEffect(() => {
    if (walked || setPanel === undefined || id === undefined) return;
    return setPanel(id, navContent(children));
  }, [walked, setPanel, id, children]);
  return null;
}

export function NavigationMenuLink({
  current,
  render,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"a">, "children"> & {
  readonly current?: boolean | undefined;
  readonly render?:
    | RenderProp<
        PartElementProps<PrimitiveState & { readonly current: boolean }>,
        PrimitiveState & { readonly current: boolean }
      >
    | undefined;
  readonly children?: ReactNode;
}): ReactNode {
  return renderElement(
    "a",
    {
      "data-slot": "navigation-menu-link",
      ...(current ? { "aria-current": "page", "data-current": "" } : {}),
      ...rest,
      ...(children === undefined ? {} : { children }),
    },
    render as never,
    {
      state: "closed",
      disabled: false,
      pending: false,
      busy: false,
      open: false,
      pressed: false,
      checked: false,
      selected: false,
      expanded: false,
      value: undefined,
      current: current === true,
    },
  );
}

export function NavigationMenuLinkIcon({
  mirror,
  children,
  ...rest
}: ComponentPropsWithoutRef<"span"> & {
  /** Marks the icon `data-mirror`, which stylesheets flip in right-to-left text. */
  readonly mirror?: boolean | undefined;
}): ReactNode {
  return createElement(
    "span",
    {
      "data-slot": "navigation-menu-link-icon",
      "aria-hidden": "true",
      ...(mirror ? { "data-mirror": "" } : {}),
      ...rest,
    },
    children,
  );
}

export function NavigationMenuViewport(
  props: ComponentPropsWithoutRef<"div"> & PopupPlacementProps,
): ReactNode {
  const scope = useContext(NavCompoundContext);
  if (scope === null) {
    const {
      side: _side,
      align: _align,
      offset: _offset,
      alignOffset: _alignOffset,
      padding: _padding,
      boundary: _boundary,
      ...rest
    } = props;
    return NavigationParts.NavigationMenuViewportPart(rest as never);
  }
  return createElement(NavViewport, { ...props, scope, host: true });
}

function NavViewport(
  props: ComponentPropsWithoutRef<"div"> &
    PopupPlacementProps & { readonly scope: NavCompoundScope; readonly host: boolean },
): ReactNode {
  const {
    scope,
    host,
    side,
    align,
    offset,
    alignOffset,
    padding,
    boundary,
    ...rest
  } = props;
  useAnnounce(host ? scope.announceViewport : undefined);
  const { viewportPlacement } = scope;
  useIsomorphicLayoutEffect(() => {
    if (!host) return;
    viewportPlacement.current = { side, align, offset, alignOffset, padding, boundary };
    return () => {
      viewportPlacement.current = undefined;
    };
  }, [host, viewportPlacement, side, align, offset, alignOffset, padding, boundary]);
  const panels = scope.items.map((item, index) =>
    createElement(NavPanelSlot, {
      key: "panel:" + item.id,
      handle: scope.handle,
      index,
      open: item.id === scope.openId,
      children: scope.panels.get(item.id),
    }),
  );
  return usePart(scope.handle, "viewport", {
    ...rest,
    children: createElement(Fragment, null, ...panels),
  });
}
