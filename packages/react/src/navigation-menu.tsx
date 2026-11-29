/**
 * @stable
 */
import { Fragment, createElement, useCallback, useMemo, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { resolvePlacement } from "@ui-kit/core";
import type {
  ChangeDetails,
  Child,
  Placement,
  PopupPlacementProps,
} from "@ui-kit/core";
import {
  navigationMenuPrimitive,
  type NavigationMenuItem,
  type PrimitiveNavigationMenuApi,
  type PrimitiveNavigationMenuOrientation,
} from "@ui-kit/core/primitives/navigation-menu";
import { descriptionNodes } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { PortalTargetProvider } from "./portal-context";
import { mergeRefs } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";
import { createNavigationSurface } from "@ui-kit/core/bindings/navigation-menu";
import type { NavigationSurface } from "@ui-kit/core/bindings/navigation-menu";

// The headless path for the navigation menu.
//
// `navigationMenuPrimitive` owns the open value, the hover intent, the roving tab
// stop, the keyboard contract and every attribute. This file owns the elements
// and the four things the kernel cannot do without a node (plan W1-11): moving
// focus, positioning the shared viewport, measuring the open panel into it and
// the indicator under the open trigger, and observing a resize.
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
  items?: readonly NavigationMenuItem[] | undefined;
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
  container?: HTMLElement | DocumentFragment | (() => HTMLElement | DocumentFragment | undefined) | undefined;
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
const EMPTY_ITEMS: readonly NavigationMenuItem[] = [];

interface TriggerProps {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly item: NavigationMenuItem;
  readonly onButton: (id: string, node: Element | null) => void;
}

/** One section: its row and its trigger. */
function NavigationTrigger(props: TriggerProps): ReactNode {
  const { handle, index, item, onButton } = props;
  const address = { index };
  const trigger = usePart(
    handle,
    "trigger",
    { ref: (node: Element | null) => onButton(item.id, node), children: item.label },
    undefined,
    address,
  );
  return usePart(handle, "item", { children: trigger }, undefined, address);
}

interface PanelProps {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly item: NavigationMenuItem;
  readonly open: boolean;
  readonly onPanel: (id: string, node: Element | null) => void;
}

/** One panel. Closed panels stay mounted (and hidden) so aria-controls resolves;
 * their content is only rendered while open. */
function NavigationPanel(props: PanelProps): ReactNode {
  const { handle, index, item, open, onPanel } = props;
  return usePart(
    handle,
    "panel",
    {
      ref: (node: Element | null) => onPanel(item.id, node),
      children: open ? descriptionNodes(item.content as readonly Child[] | undefined) : undefined,
    },
    undefined,
    { index },
  );
}

/**
 * A bar of section triggers, each opening a page-level panel.
 */
export function NavigationMenu(props: NavigationMenuProps): ReactElement {
  const {
    items = EMPTY_ITEMS,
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

  const resolved = resolvePlacement({
    placement: placementProp,
    side,
    align,
    offset: offsetProp,
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
    defaultPlacement: "bottom-start",
    defaultOffset: 8,
  });
  const placement = resolved.placement;
  const offset = resolved.offset ?? 8;

  const handle = usePrimitive(navigationMenuPrimitive, {
    items,
    orientation,
    label,
    ...(openId === undefined ? {} : { openId }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
    ...(hoverDelay === undefined ? {} : { hoverDelay }),
    ...(schedule === undefined ? {} : { schedule }),
    ...(id === undefined ? {} : { id }),
  });
  const api = handle.api;
  useControllerAttach(controller, api);
  const instance = handle.instance;
  const loose = handle as unknown as HeadlessHandle<Record<string, unknown>, unknown, unknown>;

  const navNode = useRef<HTMLElement | null>(null);
  const viewportNode = useRef<HTMLElement | null>(null);
  const indicatorNode = useRef<HTMLElement | null>(null);
  const surfaceRef = useRef<NavigationSurface | null>(null);
  surfaceRef.current ??= createNavigationSurface(api, () => instance.get());
  const surface = surfaceRef.current;

  const onButton = useCallback((id: string, node: Element | null) => surface.button(id, node), [surface]);
  const onPanel = useCallback((id: string, node: Element | null) => surface.panel(id, node), [surface]);

  const navRef = useCallback((node: Element | null) => {
    navNode.current = node instanceof HTMLElement ? node : null;
  }, []);
  const rootRef = useMemo(() => mergeRefs<HTMLElement>(navRef, ref), [navRef, ref]);

  const viewportRef = useCallback((node: Element | null) => {
    viewportNode.current = node instanceof HTMLElement ? node : null;
  }, []);

  const indicatorRef = useCallback((node: Element | null) => {
    indicatorNode.current = node instanceof HTMLElement ? node : null;
  }, []);

  // Focus requests: a keyboard open moves into the panel, Escape returns to the
  // trigger, an arrow move follows the roving stop.
  useIsomorphicLayoutEffect(() => {
    surface.syncFocus();
  });

  // The measured half: the viewport sized from the open panel and positioned
  // against its trigger, and the indicator on the open trigger. It runs after
  // every commit because any of them may have changed.
  useIsomorphicLayoutEffect(() => {
    surface.sync(
      { nav: navNode.current, viewport: viewportNode.current, indicator: indicatorNode.current },
      { placement, offset, alignOffset, padding: resolved.padding, boundary: resolved.boundary, arrow, arrowPadding },
    );
  });

  // Unmount: the pending hover clock, the observer and the layer entry all go.
  useIsomorphicLayoutEffect(() => {
    return () => {
      api.cancel();
      surface.dispose();
    };
  }, [api, surface]);

  const rows = items.map((item, index) =>
    createElement(NavigationTrigger, {
      key: "item:" + item.id,
      handle: loose,
      index,
      item,
      onButton,
    }),
  );

  const open = api.visibleOpenId();
  const panelNodes = items.map((item, index) =>
    createElement(NavigationPanel, {
      key: "panel:" + item.id,
      handle: loose,
      index,
      item,
      open: item.id === open,
      onPanel,
    }),
  );

  const list = usePart(loose, "list", { children: rows });
  const indicator = usePart(loose, "indicator", { ref: indicatorRef });
  const viewport = usePart(loose, "viewport", {
    ref: viewportRef,
    children: createElement(Fragment, null, ...panelNodes),
  });

  const containerElement =
    typeof container === "function" ? container() : container;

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
        ref: rootRef,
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

export { NavigationMenuRoot, NavigationMenuViewport, NavigationMenuIndicator, NavigationMenuItem } from "./navigation-menu-parts";
export type { NavigationMenuRootProps } from "./navigation-menu-parts";
