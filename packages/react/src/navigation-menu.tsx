/**
 * @stable
 */
import { Fragment, createContext, createElement, isValidElement, useContext, useMemo, useRef } from "react";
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
import { useAnnounce, usePresence } from "./compound-registry";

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
// - **Panels live inside the viewport.** The view-based component portalled every
//   panel to the layer root and then moved the open one into the viewport element,
//   because it owned its DOM and could move nodes safely. React (and Solid) own
//   these nodes, so moving one out from under its parent would break removal. The
//   viewport is therefore the one positioned box and every panel renders inside
//   it: hidden while closed, the open one the only visible child. Every panel
//   still exists so `aria-controls` always resolves, and content is still only
//   rendered while open, so a closed panel holds nothing focusable. The visible
//   difference is that a closed viewport is no longer empty — it contains its
//   hidden panels.
// - **Focus is a request, not a call.** The primitive records which element to
//   focus (`focusToken`/`focusTarget`); an effect here performs it, so the
//   keyboard path (`ArrowDown` opens and moves into the panel, Escape closes and
//   returns to the trigger) works from real nodes without the kernel knowing one.
//
// The parts surface (./navigation-menu-parts) still composes the view-based
// component: a headless part cannot render the trigger inside an item or the
// panel's content, because the kernel has no default content (plan W1-14). That is
// recorded as an open item rather than silently dropping the content.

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
  /** Gap between the trigger and the panel, in pixels. `sideOffset` is the same number. */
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
  /** Alias for `onOpenChange`. */
  onValueChange?: ((value: string | undefined) => void) | undefined;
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
  readonly panels: Map<number, ReactNode>;
  /** The host's viewport announces itself here, so the root drops its default one. */
  readonly announceViewport: () => () => void;
  /** The host viewport's placement props, read when the open panel is positioned. */
  readonly viewportPlacement: { current: PopupPlacementProps | undefined };
}
const NavCompoundContext = createContext<NavCompoundScope | null>(null);
const NavItemIndexContext = createContext<number | null>(null);

function extractNavCompound(children: ReactNode): {
  items: NavigationMenuItemData[];
  panels: Map<number, ReactNode>;
  isCompound: boolean;
  hasViewport: boolean;
} {
  const items: NavigationMenuItemData[] = [];
  const panels = new Map<number, ReactNode>();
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
      let label = id;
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
          const raw = innerEl.props["children"];
          const content =
            typeof raw === "function"
              ? (raw as (state: { readonly motion?: string | undefined }) => ReactNode)({
                  motion: undefined,
                })
              : (raw as ReactNode);
          panels.set(idx, content);
        } else if (innerEl.props["children"] !== undefined) {
          walkItem(innerEl.props["children"] as ReactNode);
        }
      };
      walkItem(el.props["children"] as ReactNode);
      items.push({ id, label });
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
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
    arrow,
    arrowPadding,
    container,
    label = "Navigation",
    openId,
    onOpenChange,
    onValueChange,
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
  const items = itemsProp ?? extracted?.items ?? EMPTY_ITEMS;
  const isCompound = extracted !== null;
  const viewportPresence = usePresence();
  const viewportPlacement = useRef<PopupPlacementProps | undefined>(undefined);

  // The host's viewport props win over the root's, prop by prop.
  const resolvePosition = () => {
    const fromViewport = viewportPlacement.current ?? {};
    const resolved = resolvePlacement({
      placement: placementProp,
      side: fromViewport.side ?? side,
      align: fromViewport.align ?? align,
      offset: fromViewport.sideOffset ?? offsetProp,
      sideOffset,
      alignOffset: fromViewport.alignOffset ?? alignOffset,
      collisionPadding: fromViewport.collisionPadding ?? collisionPadding,
      collisionBoundary: fromViewport.collisionBoundary ?? collisionBoundary,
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

  const handleOpenChange = (next: string | undefined, details: ChangeDetails<string>): void => {
    onOpenChange?.(next, details);
    onValueChange?.(next);
  };

  const handle = usePrimitive(navigationMenuPrimitive, {
    items,
    orientation,
    label,
    ...(openId === undefined ? {} : { openId }),
    ...(onOpenChange !== undefined || onValueChange !== undefined
      ? { onOpenChange: handleOpenChange }
      : {}),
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
      panels: extracted?.panels ?? new Map(),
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
  if (scope === null) {
    return NavigationParts.NavigationMenuItem({ children, ...rest } as never);
  }
  const index =
    value !== undefined
      ? Math.max(
          0,
          scope.items.findIndex((it) => it.id === value),
        )
      : 0;
  return createElement(
    NavItemIndexContext.Provider,
    { value: index },
    usePart(scope.handle, "item", { ...rest, children }, undefined, { index }),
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

/** An item's panel content. It renders inside the menu's viewport while its item is open. */
export function NavigationMenuContent(_props: {
  readonly children?: ReactNode | ((state: { readonly motion?: string | undefined }) => ReactNode);
}): ReactNode {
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
      sideOffset: _sideOffset,
      alignOffset: _alignOffset,
      collisionPadding: _collisionPadding,
      collisionBoundary: _collisionBoundary,
      ...rest
    } = props;
    return NavigationParts.NavigationMenuViewport(rest as never);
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
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
    ...rest
  } = props;
  useAnnounce(host ? scope.announceViewport : undefined);
  const { viewportPlacement } = scope;
  useIsomorphicLayoutEffect(() => {
    if (!host) return;
    viewportPlacement.current = { side, align, sideOffset, alignOffset, collisionPadding, collisionBoundary };
    return () => {
      viewportPlacement.current = undefined;
    };
  }, [host, viewportPlacement, side, align, sideOffset, alignOffset, collisionPadding, collisionBoundary]);
  const panels = scope.items.map((item, index) =>
    createElement(NavPanelSlot, {
      key: "panel:" + item.id,
      handle: scope.handle,
      index,
      open: item.id === scope.openId,
      children: scope.panels.get(index),
    }),
  );
  return usePart(scope.handle, "viewport", {
    ...rest,
    children: createElement(Fragment, null, ...panels),
  });
}
