/**
 * @stable
 */
import { Fragment, createContext, createElement, isValidElement, useCallback, useContext, useId, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { resolvePlacement } from "@bevelo/core";
import type {
  ChangeDetails,
  Child,
  Placement,
  PopupPlacementProps,
} from "@bevelo/core";
import { whenSettled } from "@bevelo/dom";
import { shallowEqualRecord } from "@bevelo/runtime/equal";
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
import { resolveClassName } from "./state-class";
import * as NavigationParts from "./navigation-menu-parts";
import { asItemIcon, definedProps, iconNode, idlePartState, nodeText, renderMirrorIcon } from "./compound-helpers";
import { useAnnounce, useCollection, useCollectionItem, usePresence } from "./compound-registry";
import type { RegisterEntry } from "./compound-registry";

// The headless path for the navigation menu.
//
// `navigationMenuPrimitive` owns the open value, the pointer's intent, the
// keyboard contract and every attribute. Core's slot bindings own the elements'
// behavior: focus movement, the Tab order the open panel joins, the shared
// viewport's positioning and measurement, the indicator, the resize
// observation. This file owns the elements' content and their motion.
//
// Three structural choices are worth naming:
//
// - **Composed parts follow the disclosure navigation pattern.** A bar built
//   from `NavigationMenuList` and `NavigationMenuItem` is a list of buttons and
//   links that Tab reaches one at a time, with no menu roles; the
//   `items`-driven form is the menubar the primitive defaults to.
// - **Panels live inside the viewport, when there is one.** React owns these
//   nodes, so moving a panel out from under its parent into a shared viewport
//   would break removal. The viewport is therefore the one positioned box and
//   every panel renders inside it: hidden while closed, the open one the only
//   visible child. Without a viewport each panel is its own positioned box,
//   rendered in its row.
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
  offset?: PopupPlacementProps["offset"] | undefined;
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
  /** The section open before the bar owns the value. */
  defaultOpenId?: string | undefined;
  /** The host's value. A present value makes the panel controlled, and `null` is controlled and closed. */
  openId?: string | null | undefined;
  /** Reported whenever the open section changes; undefined for closed. */
  onOpenChange?:
    | ((id: string | undefined, details: ChangeDetails<string>) => void)
    | undefined;
  /** Reported once the bar has finished opening or closing, after its motion. */
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  /** How long a hover waits before a panel opens, in milliseconds. */
  hoverDelay?: number | undefined;
  /** How long the pointer has to be away before the open panel closes, in milliseconds. */
  closeDelay?: number | undefined;
  /** Whether resting the pointer on a trigger opens its panel. */
  openOnHover?: boolean | undefined;
  /** Whether pressing a link inside a panel closes the bar. */
  closeOnSelect?: boolean | undefined;
  /** The clock hover intent runs on. Defaults to setTimeout. */
  schedule?: ((run: () => void, delayMs: number) => { cancel(): void }) | undefined;
  /** Id prefix for the bar's buttons and panels. */
  id?: string | undefined;
  className?: string | ((state: NavigationPartState) => string) | undefined;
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

/**
 * The props of a part the kernel renders, with `className` allowed to follow
 * the part's state.
 */
type NavPartProps<P> = Omit<P, "className"> & {
  readonly className?: string | ((state: PrimitiveState) => string) | undefined;
};

/** One shared empty list: the kernel compares options by identity. */
const EMPTY_ITEMS: readonly NavigationMenuItemData[] = [];
const EMPTY_PANELS: ReadonlyMap<string, NavPanelEntry> = /* @__PURE__ */ new Map();

/** How a panel moves as it takes the viewport, or gives it up. */
type NavMotion = "from-start" | "from-end" | "to-start" | "to-end";

/** What a `NavigationMenuContent` contributes: its children and its own props. */
interface NavPanelEntry {
  readonly children: ReactNode;
  readonly keepMounted: boolean;
  readonly hiddenUntilFound: boolean;
  readonly props: Record<string, unknown>;
  readonly render: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
}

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
  readonly panels: ReadonlyMap<string, NavPanelEntry>;
  readonly walkedPanels: ReadonlyMap<string, NavPanelEntry>;
  readonly setPanel: (id: string, entry: NavPanelEntry) => () => void;
  readonly register: RegisterEntry<NavEntry>;
  /** Whether a viewport holds the panels; without one each panel is its own box. */
  readonly hasViewport: boolean;
  /** Set by an indicator that follows the pointer, which is an option of the bar. */
  readonly setIndicatorFollowHover: (follow: boolean) => void;
  /** The host's viewport announces itself here, so a panel knows where it renders. */
  readonly announceViewport: () => () => void;
  /** The host viewport's placement props, read when the open panel is positioned. */
  readonly viewportPlacement: { current: PopupPlacementProps | undefined };
  /** The item giving the viewport up, and how each side moves. */
  readonly motion: NavMotionState;
  readonly settleExit: () => void;
  readonly viewportExiting: boolean;
  readonly settleViewport: () => void;
}
const NavCompoundContext = /* @__PURE__ */ createContext<NavCompoundScope | null>(null);
const NavItemIndexContext = /* @__PURE__ */ createContext<number | null>(null);
const NavItemValueContext = /* @__PURE__ */ createContext<string | undefined>(undefined);

/** An item as the collection registry sees it. */
interface NavEntry {
  readonly value: string;
  readonly label: string;
  readonly kind: "trigger" | "link";
}

/** What one row holds: its name, its panel, and whether it discloses one at all. */
interface NavItemRead {
  readonly label: string;
  readonly entry: NavPanelEntry | null;
  readonly hasContent: boolean;
  readonly kind: "trigger" | "link";
}

/** An item's label (its trigger's or link's text) and its content part's props. */
function readNavItem(id: string, children: ReactNode): NavItemRead {
  let label = id;
  let entry: NavPanelEntry | null = null;
  let hasContent = false;
  let hasTrigger = false;
  const walkItem = (inner: ReactNode): void => {
    if (Array.isArray(inner)) {
      for (const k of inner) walkItem(k as ReactNode);
      return;
    }
    if (!isValidElement(inner)) return;
    const innerEl = inner as ReactElement<Record<string, unknown>>;
    if (innerEl.type === NavigationMenuTrigger || innerEl.type === NavigationMenuLink) {
      if (innerEl.type === NavigationMenuTrigger) hasTrigger = true;
      label = nodeText(innerEl.props["children"] as ReactNode) || label;
    } else if (innerEl.type === NavigationMenuContent) {
      hasContent = true;
      entry = navPanelEntry(innerEl.props as NavigationMenuContentProps);
    } else if (innerEl.props["children"] !== undefined) {
      walkItem(innerEl.props["children"] as ReactNode);
    }
  };
  walkItem(children);
  return { label, entry, hasContent, kind: hasTrigger ? "trigger" : "link" };
}

/** A content part's props, split into what the panel element takes and what the root needs. */
function navPanelEntry(props: NavigationMenuContentProps): NavPanelEntry {
  const {
    children,
    keepMounted,
    hiddenUntilFound,
    render,
    side: _side,
    align: _align,
    offset: _offset,
    alignOffset: _alignOffset,
    padding: _padding,
    boundary: _boundary,
    ...rest
  } = props;
  return {
    children: navContent(children),
    keepMounted: keepMounted === true,
    hiddenUntilFound: hiddenUntilFound === true,
    // A panel the host names itself keeps that name: with both mechanisms on
    // one region, the trigger's would win silently.
    props: namesItself(rest, render) ? { ...rest, "aria-labelledby": null } : rest,
    render: isPanelRender(render) ? render : undefined,
  };
}

/** Narrow a element-or-function render channel to the panel's contract. */
function isPanelRender(
  value: unknown,
): value is RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> {
  return typeof value === "function" || isValidElement(value);
}

/** Whether the host names the panel, through its props or its own element. */
function namesItself(props: Record<string, unknown>, render: unknown): boolean {
  const named = (candidate: Record<string, unknown>): boolean =>
    candidate["aria-label"] !== undefined || candidate["aria-labelledby"] !== undefined;
  return (
    named(props) || (isValidElement(render) && named(render.props as Record<string, unknown>))
  );
}

function navContent(raw: unknown): ReactNode {
  return typeof raw === "function"
    ? (raw as (state: { readonly motion?: string | undefined }) => ReactNode)({ motion: undefined })
    : (raw as ReactNode);
}

function extractNavCompound(children: ReactNode): {
  items: NavigationMenuItemData[];
  panels: Map<string, NavPanelEntry>;
  isCompound: boolean;
  hasViewport: boolean;
} {
  const items: NavigationMenuItemData[] = [];
  const panels = new Map<string, NavPanelEntry>();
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
      const value = el.props["value"];
      // A row the host left unnamed names itself once it mounts; the walk has
      // no position to name it by that the row could agree with.
      if (typeof value !== "string" || value === "") return;
      const read = readNavItem(value, el.props["children"] as ReactNode);
      if (read.hasContent && read.entry !== null) panels.set(value, read.entry);
      items.push({ id: value, label: read.label, kind: read.kind });
    }
  };
  walk(children);
  return { items, panels, isCompound, hasViewport };
}

/** The item giving the viewport up, and the direction each side moves in. */
interface NavMotionState {
  readonly open: string | undefined;
  readonly exiting: string | undefined;
  readonly enter: NavMotion | undefined;
  readonly exit: NavMotion | undefined;
}

const STILL: NavMotionState = { open: undefined, exiting: undefined, enter: undefined, exit: undefined };

/**
 * Whether a part is still showing its starting style, which it does for one
 * paint each time it turns open.
 *
 * The flag belongs to the render, not to an effect: the same commit that stops
 * hiding the element gives it the starting style, so the first style the
 * browser resolves for it is that one. Written from an effect instead, the
 * element would already have resolved its open style — anything that measures
 * in that commit asks for it — and the starting style would animate towards
 * rather than away from.
 */
function useEnter(open: boolean): boolean {
  const [entering, setEntering] = useState(false);
  const wasOpen = useRef(open);
  if (wasOpen.current !== open) {
    wasOpen.current = open;
    setEntering(open);
  }
  useIsomorphicLayoutEffect(() => {
    if (!entering) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A frame, then a task: the frame's callback runs before the paint it
    // belongs to, and the task after it.
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => setEntering(false), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [entering]);
  return entering;
}

/**
 * One panel in the bar: its element, its motion and its presence.
 *
 * A panel that gives way to another keeps its content and its ending style until
 * its animations finish, so the two panels cross over. One that closes with the
 * bar does too, but inside a viewport it stays for as long as the viewport's own
 * exit (`held`), so the box never empties before it has gone. A bar opening from
 * closed, or closing, has no direction to move in, so it gets no motion.
 */
function NavPanelSlot(props: {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly open: boolean;
  readonly exiting: boolean;
  /** Closing with the bar: nothing inside can be reached, as in any closing popup. */
  readonly closing: boolean;
  /** The viewport ends this panel's exit with its own. */
  readonly held?: boolean | undefined;
  readonly motion: NavMotion | undefined;
  readonly entry: NavPanelEntry | undefined;
  readonly onSettled: () => void;
  readonly placement?: PopupPlacementProps | undefined;
}): ReactNode {
  const { handle, index, open, exiting, closing, held = false, motion, entry, onSettled } = props;
  const element = useRef<HTMLElement | null>(null);
  const ref = useCallback((node: HTMLElement | null) => {
    element.current = node;
  }, []);
  const findable = entry?.hiddenUntilFound === true && !open && !exiting;
  const entering = useEnter(open);
  useIsomorphicLayoutEffect(() => {
    const node = element.current;
    // A renderer writes `hidden` as a boolean, so the findable value goes back
    // after every commit.
    if (node !== null && findable && node.getAttribute("hidden") !== "until-found") {
      node.setAttribute("hidden", "until-found");
    }
  });
  useIsomorphicLayoutEffect(() => {
    const node = element.current;
    if (!exiting || held || node === null) return undefined;
    return whenSettled(node, onSettled);
  }, [exiting, held, onSettled]);
  const shown = open || exiting;
  const mounted = shown || entry?.keepMounted === true || entry?.hiddenUntilFound === true;
  return usePart(
    handle,
    "panel",
    {
      ...entry?.props,
      ref,
      ...(motion === undefined ? {} : { "data-motion": motion }),
      ...(entering ? { "data-starting-style": "" } : {}),
      ...(exiting ? { "data-ending-style": "" } : {}),
      ...(closing ? { inert: true } : {}),
      ...(shown ? { hidden: false } : findable ? { hidden: "until-found" } : {}),
      children: mounted ? entry?.children : undefined,
    },
    entry?.render,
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
    defaultOpenId,
    openId,
    onOpenChange,
    onOpenChangeComplete,
    hoverDelay,
    closeDelay,
    openOnHover,
    closeOnSelect,
    schedule,
    id,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  // A bar inside another bar's panel is no landmark of its own.
  const nested = useContext(NavCompoundContext) !== null;
  const extracted = useMemo(
    () => (itemsProp === undefined && children !== undefined ? extractNavCompound(children) : null),
    [itemsProp, children],
  );
  const walkedEntries = useMemo(
    () =>
      (extracted?.items ?? EMPTY_ITEMS).map(
        (item): NavEntry => ({ value: item.id, label: item.label, kind: item.kind ?? "trigger" }),
      ),
    [extracted],
  );
  const collection = useCollection(walkedEntries);
  const registeredItems = collection.items;
  const compoundItems = useMemo(
    () =>
      registeredItems === walkedEntries
        ? (extracted?.items ?? EMPTY_ITEMS)
        : registeredItems.map((entry): NavigationMenuItemData => ({ id: entry.value, label: entry.label, kind: entry.kind })),
    [registeredItems, walkedEntries, extracted],
  );
  const items = itemsProp ?? compoundItems;
  const isCompound = extracted !== null;
  const [setPanels, setSetPanels] = useState<ReadonlyMap<string, NavPanelEntry>>(EMPTY_PANELS);
  const setPanel = useCallback((panelId: string, entry: NavPanelEntry) => {
    setSetPanels((current) => new Map(current).set(panelId, entry));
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
    for (const [key, entry] of setPanels) merged.set(key, entry);
    return merged;
  }, [extracted, setPanels]);
  const viewportPresence = usePresence();
  const viewportPlacement = useRef<PopupPlacementProps | undefined>(undefined);
  const [indicatorFollowHover, setIndicatorFollowHover] = useState(false);
  const hasViewport = extracted?.hasViewport === true || viewportPresence.present;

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

  const handle = usePrimitive(navigationMenuPrimitive, definedProps({
    items,
    orientation,
    label,
    pattern: isCompound ? "disclosure" : undefined,
    nested: nested || undefined,
    indicatorFollowHover,
    defaultOpenId,
    openId,
    onOpenChange,
    hoverDelay,
    closeDelay,
    openOnHover,
    closeOnSelect,
    schedule,
    id,
    position: resolvePosition,
  }));
  const api = handle.api;
  useControllerAttach(controller, api);
  const loose = handle as unknown as HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  const open = api.visibleOpenId();
  const rawContainer = typeof container === "function" ? container() : container;
  const containerElement = rawContainer ?? undefined;

  // The panel leaving, whether another takes its place or the bar closes. Only a
  // crossover between two panels has a direction to move in.
  const [motion, setMotion] = useState<NavMotionState>({ ...STILL, open });
  if (motion.open !== open) {
    const from = motion.open;
    const indexOf = (value: string | undefined): number => items.findIndex((item) => item.id === value);
    const crossing = from !== undefined && open !== undefined;
    const forward = crossing && indexOf(open) > indexOf(from);
    setMotion({
      open,
      exiting: from !== undefined && panels.has(from) ? from : undefined,
      enter: crossing ? (forward ? "from-end" : "from-start") : undefined,
      exit: crossing ? (forward ? "to-start" : "to-end") : undefined,
    });
  }
  const settleExit = useCallback(() => {
    setMotion((current) => (current.exiting === undefined ? current : { ...current, exiting: undefined, exit: undefined }));
  }, []);

  // The viewport's own presence: it enters when the bar opens and stays in the
  // page, playing its exit, until the close has finished.
  const isOpen = open !== undefined;
  const [viewport, setViewport] = useState<{ readonly open: boolean; readonly exiting: boolean }>({
    open: isOpen,
    exiting: false,
  });
  if (viewport.open !== isOpen) {
    setViewport({ open: isOpen, exiting: !isOpen && hasViewport });
  }
  const settleViewport = useCallback(() => {
    setViewport((current) => (current.exiting ? { ...current, exiting: false } : current));
    settleExit();
  }, [settleExit]);
  const leaving = viewport.exiting || (motion.exiting !== undefined && panels.has(motion.exiting));

  const completeRef = useRef(onOpenChangeComplete);
  completeRef.current = onOpenChangeComplete;
  const reported = useRef(isOpen);
  useIsomorphicLayoutEffect(() => {
    // A close is complete once the viewport, or the panel without one, has played its exit.
    if (reported.current === isOpen || (!isOpen && leaving)) return;
    reported.current = isOpen;
    completeRef.current?.(isOpen);
  }, [isOpen, leaving]);

  if (isCompound) {
    const scope: NavCompoundScope = {
      handle: loose,
      openId: open,
      items,
      panels,
      walkedPanels: extracted?.panels ?? EMPTY_PANELS,
      setPanel,
      register: collection.register,
      hasViewport,
      setIndicatorFollowHover,
      announceViewport: viewportPresence.announce,
      viewportPlacement,
      motion,
      settleExit,
      viewportExiting: viewport.exiting,
      settleViewport,
    };
    return createElement(
      PortalTargetProvider,
      { container: containerElement },
      createElement(
        NavCompoundContext.Provider,
        { value: scope },
        usePart(
          loose,
          "root",
          {
            ...element,
            className,
            style,
            ref,
            children,
          },
          render,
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
  const viewportNode = usePart(loose, "viewport", {
    children: createElement(Fragment, null, ...panelNodes),
  });

  return createElement(
    PortalTargetProvider,
    { container: containerElement },
    usePart(
      loose,
      "root",
      {
        ...element,
        className,
        style,
        ref,
        children: createElement(Fragment, null, list, indicator, viewportNode),
      },
      render,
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
}: NavPartProps<ComponentPropsWithoutRef<"ul">>): ReactNode {
  const scope = useContext(NavCompoundContext);
  if (scope === null) return createElement("ul", rest, children);
  return usePart(scope.handle, "list", { ...rest, children });
}

export function NavigationMenuItem({
  value,
  children,
  ...rest
}: NavPartProps<ComponentPropsWithoutRef<"li">> & { readonly value?: string | undefined }): ReactNode {
  const scope = useContext(NavCompoundContext);
  // A row the host left unnamed names itself, so the bar can still report it
  // and move focus to it.
  const generated = useId();
  const id = value !== undefined && value !== "" ? value : generated;
  const read = readNavItem(id, children);
  const itemRef = useCollectionItem(scope?.register, { value: id, label: read.label, kind: read.kind });
  if (scope === null) {
    return NavigationParts.NavigationMenuItemPart({ children, ...rest });
  }
  const found = scope.items.findIndex((it) => it.id === id);
  // Until the root has this row's registration it has no index; a hidden
  // marker holds its place in document order.
  if (found === -1) return createElement("li", { ref: itemRef, hidden: true });
  return createElement(
    NavItemValueContext.Provider,
    { value: id },
    createElement(
      NavItemIndexContext.Provider,
      { value: found },
      createElement(NavItemPart, {
        handle: scope.handle,
        index: found,
        host: { ...rest, ref: itemRef, children },
      }),
    ),
  );
}

export function NavigationMenuTrigger({
  disabled = false,
  render,
  children,
  className,
  ...rest
}: NavPartProps<ComponentPropsWithoutRef<"button">> & {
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
        ...(className === undefined ? {} : { className: resolveClassName(className, idlePartState()) }),
        ...(children === undefined ? {} : { children }),
      },
      render,
    );
  }
  const state = scope.handle.part("trigger", { index })?.state as PrimitiveState | undefined;
  return usePart(
    scope.handle,
    "trigger",
    {
      ...rest,
      ...(className === undefined ? {} : { className: resolveClassName(className, state ?? idlePartState()) }),
      ...(disabled ? { disabled: true, "aria-disabled": "true", "data-disabled": "" } : {}),
      ...(children === undefined ? {} : { children }),
    },
    render,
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

/** The props a `NavigationMenuContent` takes. */
export type NavigationMenuContentProps = NavPartProps<
  Omit<ComponentPropsWithoutRef<"div">, "children">
> &
  PopupPlacementProps & {
    readonly children?: ReactNode | ((state: { readonly motion?: string | undefined }) => ReactNode);
    /** Keeps the closed panel in the page, hidden. */
    readonly keepMounted?: boolean | undefined;
    /** Keeps the closed panel in the page as `hidden="until-found"`, so find in page can open it. */
    readonly hiddenUntilFound?: boolean | undefined;
    /** Replace the panel's element. It receives the part's props and state. */
    readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  };

/**
 * An item's panel content. With a viewport it renders inside it, so one box
 * holds every panel; without one it is its own box, positioned in its row. The
 * root reads it from its children, and content the root cannot see (an item
 * inside another component) hands itself over on mount.
 */
export function NavigationMenuContent(props: NavigationMenuContentProps): ReactNode {
  const scope = useContext(NavCompoundContext);
  const index = useContext(NavItemIndexContext);
  const id = useContext(NavItemValueContext);
  const walked = scope === null || id === undefined || scope.walkedPanels.has(id);
  const setPanel = scope?.setPanel;
  const entry = navPanelEntry(props);
  const entryVersionRef = useRef<{ entry: typeof entry; version: number } | undefined>(undefined);
  const prevEntry = entryVersionRef.current?.entry;
  if (
    prevEntry === undefined ||
    prevEntry.keepMounted !== entry.keepMounted ||
    prevEntry.hiddenUntilFound !== entry.hiddenUntilFound ||
    !shallowEqualRecord(prevEntry.props, entry.props)
  ) {
    entryVersionRef.current = { entry, version: (entryVersionRef.current?.version ?? 0) + 1 };
  }
  const entryVersion = entryVersionRef.current!.version;
  const latest = useRef(entry);
  latest.current = entry;
  const { children } = props;
  useIsomorphicLayoutEffect(() => {
    if (walked || setPanel === undefined || id === undefined) return;
    return setPanel(id, latest.current);
  }, [walked, setPanel, id, children, entryVersion]);
  if (scope === null || scope.hasViewport || id === undefined || index === null) return null;
  // Without a viewport the panel is its own positioned box, here in its row.
  return createElement(NavPanelSlot, {
    handle: scope.handle,
    index,
    open: id === scope.openId,
    exiting: id === scope.motion.exiting,
    closing: id === scope.motion.exiting && scope.openId === undefined,
    motion: id === scope.openId ? scope.motion.enter : id === scope.motion.exiting ? scope.motion.exit : undefined,
    entry,
    onSettled: scope.settleExit,
  });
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
  const scope = useContext(NavCompoundContext);
  const id = useContext(NavItemValueContext);
  // A link in the bar is one of its stops, so the bar's arrow keys reach it;
  // a link inside a panel belongs to the panel's own order.
  const onKeyDown =
    scope === null || id === undefined
      ? rest.onKeyDown
      : (event: Parameters<NonNullable<typeof rest.onKeyDown>>[0]) => {
          rest.onKeyDown?.(event);
          if (!event.defaultPrevented) {
            (scope.handle.api as PrimitiveNavigationMenuApi).pressKey(id, event.nativeEvent);
          }
        };
  return renderElement(
    "a",
    {
      "data-slot": "navigation-menu-link",
      ...(iconNode(children) === undefined ? {} : { "data-has-icon": "" }),
      ...(current ? { "aria-current": "page", "data-current": "" } : {}),
      ...rest,
      ...(onKeyDown === undefined ? {} : { onKeyDown }),
      ...(children === undefined ? {} : { children }),
    },
    render,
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

export const NavigationMenuLinkIcon = /* @__PURE__ */ asItemIcon(
  function NavigationMenuLinkIcon({
    mirror,
    ...rest
  }: ComponentPropsWithoutRef<"span"> & {
    /** Marks the icon `data-mirror`, which stylesheets flip in right-to-left text. */
    readonly mirror?: boolean | undefined;
  }): ReactNode {
    return renderMirrorIcon(mirror, rest as Record<string, unknown>, {
      "data-slot": "navigation-menu-link-icon",
    });
  },
);

/** Sits under the open trigger, or under the item marked as the current page while every panel is closed. */
export function NavigationMenuIndicator({
  followHover = false,
  ...rest
}: NavPartProps<ComponentPropsWithoutRef<"div">> & {
  /** Follows the item under the pointer instead of resting on the open one. */
  readonly followHover?: boolean | undefined;
}): ReactNode {
  const scope = useContext(NavCompoundContext);
  if (scope === null) return NavigationParts.NavigationMenuIndicatorPart(rest);
  return createElement(NavIndicator, { ...rest, scope, followHover });
}

function NavIndicator(
  props: NavPartProps<ComponentPropsWithoutRef<"div">> & {
    readonly scope: NavCompoundScope;
    readonly followHover: boolean;
  },
): ReactNode {
  const { scope, followHover, ...rest } = props;
  const { setIndicatorFollowHover } = scope;
  useIsomorphicLayoutEffect(() => {
    setIndicatorFollowHover(followHover);
  }, [setIndicatorFollowHover, followHover]);
  return usePart(scope.handle, "indicator", rest);
}

type NavViewportProps = NavPartProps<ComponentPropsWithoutRef<"div">> & PopupPlacementProps;

export function NavigationMenuViewport(props: NavViewportProps): ReactNode {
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
    return NavigationParts.NavigationMenuViewportPart(rest);
  }
  return createElement(NavViewport, { ...props, scope, host: true });
}

function NavViewport(
  props: NavViewportProps & { readonly scope: NavCompoundScope; readonly host: boolean },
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
  const element = useRef<HTMLElement | null>(null);
  const ref = useCallback((node: HTMLElement | null) => {
    element.current = node;
  }, []);
  const open = scope.openId !== undefined;
  const exiting = scope.viewportExiting;
  const entering = useEnter(open);
  const settle = scope.settleViewport;
  useIsomorphicLayoutEffect(() => {
    const node = element.current;
    if (!exiting || node === null) return undefined;
    return whenSettled(node, settle);
  }, [exiting, settle]);
  const panels = scope.items.map((item, index) =>
    createElement(NavPanelSlot, {
      key: "panel:" + item.id,
      handle: scope.handle,
      index,
      open: item.id === scope.openId,
      exiting: item.id === scope.motion.exiting,
      closing: item.id === scope.motion.exiting && !open,
      held: exiting,
      motion:
        item.id === scope.openId
          ? scope.motion.enter
          : item.id === scope.motion.exiting
            ? scope.motion.exit
            : undefined,
      entry: scope.panels.get(item.id),
      onSettled: scope.settleExit,
    }),
  );
  return usePart(scope.handle, "viewport", {
    ...rest,
    ref,
    ...(entering ? { "data-starting-style": "" } : {}),
    ...(exiting ? { hidden: false, "data-ending-style": "" } : {}),
    children: createElement(Fragment, null, ...panels),
  });
}

// The compatibility names for this entry.
export * from "./compat/navigation-menu";
