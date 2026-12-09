// The Solid adapter for the navigation menu.
//
// `navigationMenuPrimitive` owns the open value, the hover intent, the roving tab
// stop, the keyboard contract and every attribute. Solid owns the elements and
// the four measured things: focus requests, the positioned viewport, the panel
// and indicator measurements, and the ResizeObserver.
//
// The structural choice is the React file's: every panel renders inside the one
// viewport, hidden while closed and the open one the only visible child. The
// panels stay where they render so Solid keeps ownership of its nodes, and a
// closed viewport therefore contains its hidden panels instead of being empty.
// The `item` and `panel` render functions put the host's own JSX in a trigger
// and in the open panel.
//
// @stable — follows semver.

import { Index, createEffect, createSignal, onCleanup } from "solid-js";
import type { Accessor, JSX } from "solid-js";
import { resolvePlacement } from "@bevelo/core";
import type { Child, PopupPlacement, PopupPlacementProps } from "@bevelo/core";
import {
  navigationMenuPrimitive,
  type NavigationMenuItem,
  type PrimitiveNavigationMenuApi,
  type PrimitiveNavigationMenuOrientation,
} from "@bevelo/core/primitives/navigation-menu";
import { descriptionNodes, hostProps } from "./headless-props";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";

/** One section, as the `item` and `panel` render functions receive it. */
export interface NavigationMenuItemState {
  readonly item: NavigationMenuItem;
  readonly open: boolean;
}

interface NavigationMenuHandle {
  readonly api: PrimitiveNavigationMenuApi;
  readonly element: HTMLElement | null;
}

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
  /** Accessible name of the navigation landmark. */
  label?: string | undefined;
  /** The host's value. A present value makes the panel controlled. */
  openId?: string | undefined;
  /** Reported whenever the open section changes; undefined for closed. */
  onOpenChange?: ((id: string | undefined) => void) | undefined;
  /** How long a hover waits before a panel opens, in milliseconds. */
  hoverDelay?: number | undefined;
  /** The clock hover intent runs on. Defaults to setTimeout. */
  schedule?: ((run: () => void, delayMs: number) => { cancel(): void }) | undefined;
  /** Id prefix for the bar's buttons and panels. */
  id?: string | undefined;
  /** Preferred side of an open panel; flips when there is no room. `side`/`align` compose into this. */
  placement?: PopupPlacement | undefined;
  /** The arrow element, positioned along the panel's anchor-facing edge. */
  arrow?: (() => HTMLElement | undefined) | undefined;
  /** Distance kept between the arrow and the panel's corners. */
  arrowPadding?: number | undefined;
  /** Receives `open()`, `close()` and the rest of the bar's api while mounted. */
  controller?: Controller<PrimitiveNavigationMenuApi> | undefined;
  /** A trigger's content; the item's label when left out. */
  item?: ((state: NavigationMenuItemState) => JSX.Element) | undefined;
  /** The open panel's content; the item's `content` list when left out. */
  panel?: ((state: NavigationMenuItemState) => JSX.Element) | undefined;
  class?: string | undefined;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?:
    | ((props: Record<string, unknown>, state: NavigationPartState) => JSX.Element)
    | undefined;
  /** Solid's ref channel: the primitive's api plus the root element. */
  ref?: ((handle: NavigationMenuHandle | null) => void) | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = [
  "items",
  "orientation",
  "label",
  "openId",
  "onOpenChange",
  "hoverDelay",
  "schedule",
  "id",
  "placement",
  "side",
  "align",
  "offset",
  "alignOffset",
  "padding",
  "boundary",
  "arrow",
  "arrowPadding",
  "controller",
  "item",
  "panel",
  "class",
  "className",
  "style",
  "render",
  "ref",
] as const;

/** One shared empty list: the kernel compares options by identity. */
const EMPTY_ITEMS: readonly NavigationMenuItem[] = [];

interface TriggerProps {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly item: Accessor<NavigationMenuItem>;
  readonly open: Accessor<boolean>;
  readonly render: ((state: NavigationMenuItemState) => JSX.Element) | undefined;
}

/** One section: its row and its trigger. */
function NavigationTrigger(props: TriggerProps): JSX.Element {
  const address = { index: props.index };
  const trigger = usePart(
    props.handle,
    "trigger",
    () => ({
      children:
        props.render === undefined
          ? props.item().label
          : props.render({ item: props.item(), open: props.open() }),
    }),
    undefined,
    address,
  );
  return usePart(props.handle, "item", () => ({ children: trigger }), undefined, address);
}

interface PanelProps {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly item: Accessor<NavigationMenuItem>;
  /** Read inside the part's factory, so a change re-renders the panel's content. */
  readonly open: Accessor<boolean>;
  readonly render: ((state: NavigationMenuItemState) => JSX.Element) | undefined;
}

/** One panel. Closed panels stay mounted (and hidden) so aria-controls resolves;
 * their content is only rendered while open. */
function NavigationPanel(props: PanelProps): JSX.Element {
  return usePart(
    props.handle,
    "panel",
    () => ({
      children: props.open()
        ? props.render === undefined
          ? descriptionNodes(props.item().content as readonly Child[] | undefined)
          : props.render({ item: props.item(), open: true })
        : undefined,
    }),
    undefined,
    { index: props.index },
  );
}

/**
 * A bar of section triggers, each opening a page-level panel.
 */
export function NavigationMenu(props: NavigationMenuProps): JSX.Element {
  const handle = usePrimitive(navigationMenuPrimitive, () => ({
    items: props.items ?? EMPTY_ITEMS,
    orientation: props.orientation ?? "horizontal",
    label: props.label ?? "Navigation",
    ...(props.openId === undefined ? {} : { openId: props.openId }),
    ...(props.onOpenChange === undefined ? {} : { onOpenChange: props.onOpenChange }),
    ...(props.hoverDelay === undefined ? {} : { hoverDelay: props.hoverDelay }),
    ...(props.schedule === undefined ? {} : { schedule: props.schedule }),
    ...(props.id === undefined ? {} : { id: props.id }),
    // A thunk: the panel binding reads it on every reposition, so a placement
    // prop that changes is seen without resynchronizing the kernel.
    position: () => {
      const resolved = resolvePlacement({
        placement: props.placement,
        side: props.side,
        align: props.align,
        offset: props.offset,
        alignOffset: props.alignOffset,
        padding: props.padding,
        boundary: props.boundary,
        defaultPlacement: "bottom-start",
        defaultOffset: 8,
      });
      return {
        placement: resolved.placement,
        offset: resolved.offset ?? 8,
        alignOffset: resolved.alignOffset,
        padding: resolved.padding,
        boundary: resolved.boundary,
        arrow: props.arrow,
        arrowPadding: props.arrowPadding,
      };
    },
  }));
  const api = handle.api;
  useControllerAttach(props.controller, api);
  const loose = handle as unknown as HeadlessHandle<Record<string, unknown>, unknown, unknown>;

  // The root node feeds the host's handle; every other element concern
  // (positioning, measurement, the indicator, focus) is the core surface's,
  // bound through the slots.
  const [rootNode, setRootNode] = createSignal<HTMLElement | null>(null);
  createEffect(() => {
    const element = rootNode();
    const callback = props.ref;
    if (element === null || callback === undefined) {
      return;
    }
    callback({ api, element });
    onCleanup(() => callback(null));
  });

  const items = (): readonly NavigationMenuItem[] => props.items ?? EMPTY_ITEMS;
  const visibleOpen = (): string | undefined => {
    handle.revision();
    return api.visibleOpenId();
  };

  // Built once, after the declarations they read: a row or panel tree built
  // inside a part's factory is a fresh, not-yet-inserted tree on each read, and
  // its ref callbacks overwrite the live buttons and panels in the maps the
  // focus and measurement effects read. Each list is wrapped in an array so
  // usePart passes it through reactively instead of caching it as a function child.
  const rowNodes = [
    <Index each={items()}>
      {(item, index) => (
        <NavigationTrigger
          handle={loose}
          index={index}
          item={item}
          open={() => visibleOpen() === item().id}
          render={props.item}
        />
      )}
    </Index>,
  ];

  const panelNodeList = [
    <Index each={items()}>
      {(item, index) => (
        <NavigationPanel
          handle={loose}
          index={index}
          item={item}
          open={() => visibleOpen() === item().id}
          render={props.panel}
        />
      )}
    </Index>,
  ];

  const list = usePart(loose, "list", () => ({ children: rowNodes }));
  const indicator = usePart(loose, "indicator", () => ({}));
  const viewport = usePart(loose, "viewport", () => ({
    children: panelNodeList,
  }));

  return usePart<NavigationPartState>(
    loose,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      class: props.class,
      className: props.className,
      style: props.style,
      ref: (node: Element | null) => {
        setRootNode(node instanceof HTMLElement ? node : null);
      },
      children: [list, indicator, viewport],
    }),
    props.render,
  ) as JSX.Element;
}

/** A controller for a `NavigationMenu`: its api (`open`, `close`, ...), once it is mounted. */
export function createNavigationMenuController(): Controller<PrimitiveNavigationMenuApi> {
  return createController<PrimitiveNavigationMenuApi>();
}
