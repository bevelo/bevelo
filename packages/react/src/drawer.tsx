/**
 * @stable
 */
// The React adapter for the drawer primitive.
//
// `drawerPrimitive` owns the open value, the reasons, the panel/title/description
// attributes, the side, the inline size and the follow offset of a swipe; React
// owns every element. The markup:
//
//   div[role=dialog][data-slot=drawer-content]   (portalled into the layer root)
//     > div[data-dialog-backdrop]                (portalled, modal only)
//     + button[data-part=handle]                 (when swiping is allowed)
//     + div[data-slot=content]                   (host content)
//     + div[data-slot=panel-content]
//     + h2[data-part=title]
//     + p[data-part=description]
//     + button[data-part=close]
//
// What stays here, because the kernel has no element:
//
// - the portal. `usePart`'s `portal` flag renders the panel and the backdrop
//   under `layerRoot()` once the client render runs, and the backdrop is kept
//   before the panel in document order (layer stacking is document order).
// - the layer behaviours: `pushLayer` makes the page inert and locks scroll while
//   the panel is modal, `bindDismissals` turns Escape and outside presses into
//   `api.dismiss`, `trapFocus` keeps Tab inside, and `rememberFocus` hands focus
//   back to the opener on close. All of them are bound on open and released on
//   close, so a closed drawer neither swallows presses nor holds focus.
// - the pointer capture the drag needs. The primitive's own listeners do the
//   math; the capture is a DOM call on the panel, so it is bound here and chained
//   after the primitive's pointerdown.
// - the presence observer. It reports the entry/exit phase through
//   `api.setPhase` / `api.setBackdropPhase`, so `data-starting-style`,
//   `data-ending-style`, `inert` and the deferred `hidden` are still the
//   primitive's attributes.
// - `children` is React content when it is nodes and the description channel when
//   it is a `Child[]`; React nodes live in the content slot, descriptions render
//   after the chrome.
//
// `SheetDrawer` is the sheet family's reading of the same surface; it is defined
// in ./sheet and re-exported here because a host picks one by what it needs.
import {
  Fragment,
  cloneElement,
  createContext,
  createElement,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { Child, LayerPhase, OverlayControllerState, OverlayOpenOptions } from "@bevelo/core";
import { clearDrawerOutlet, drawerSheet } from "@bevelo/core/bindings/drawer-sheet";
import { drawerPrimitive } from "@bevelo/core/primitives/drawer";
import type {
  PrimitiveDrawerApi,
  PrimitiveDrawerDismissReason,
  PrimitiveDrawerOptions,
  PrimitiveDrawerSide,
  PrimitiveDrawerState,
} from "@bevelo/core/primitives/drawer";
import type { SheetDetent } from "@bevelo/core/foundation/popups";
import type { SnapPoint } from "@bevelo/core/foundation/popups";

/** An element a drawer drives, and the keyframes it follows. Structural, as the primitive reads it. */
interface DrawerOutletEntry {
  readonly element: HTMLElement;
  readonly keyframes: Readonly<Record<string, readonly number[]>>;
}
import { descriptionNodes } from "./describe";
import { descriptionChannel } from "./slot-content";
import { Sheet } from "./sheet";
import { useShortcut, useShortcutHint } from "./shortcuts";
import type { SheetProps } from "./sheet";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";
import * as DrawerParts from "./drawer-parts";
import {
  assignRef,
  createOverlayController,
  definedProps,
  panelLabelAttrs,
  pickDOMAttrs,
  requireScope,
  useCompoundPart,
  useCompoundShape,
  usePanelLabel,
  usePanelLabelling,
  useRegisteredSurface,
  useSurfaceRegistration,
  useOpenChangeComplete,
  type OverlayController,
  type PanelLabelling,
  type SurfaceProps,
} from "./compound-helpers";

/** The panel's part state, as a render function sees it. */
interface DrawerPartState {
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly phase: LayerPhase;
  readonly side: PrimitiveDrawerSide;
  readonly size: number;
  readonly dragging: boolean;
  readonly dragOffset: number;
}

export type DrawerSide = PrimitiveDrawerSide | "start" | "end";

export type DrawerProps = {
  /** The host's value. A present value makes the drawer controlled. */
  open?: boolean | undefined;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** Modal drawers make the page inert, lock scroll and trap focus. */
  modal?: boolean | undefined;
  /** When false, Escape and outside presses are deferred, not handled. */
  dismissible?: boolean | undefined;
  /** What receives focus when the panel opens. */
  initialFocus?: "first" | "panel" | "none" | string | undefined;
  /** The panel's name, rendered as its heading. */
  label?: string | undefined;
  /** The panel's id, and the prefix its title/description ids derive from. */
  id?: string | undefined;
  /** Supporting text rendered inside the panel and wired to aria-describedby. */
  description?: string | undefined;
  /** React content for the content slot, or the description channel. */
  children?: ReactNode | readonly Child[] | undefined;
  /** Reports every request, widened with the reason a swipe adds. */
  onOpenChange?: ((open: boolean, reason: PrimitiveDrawerDismissReason) => void) | undefined;
  /** Reports once the drawer has finished opening or closing, after its motion. */
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  /** The viewport edge the drawer is anchored to. */
  side?: DrawerSide | undefined;
  /** Length in px; 0 leaves it to the stylesheet. */
  size?: number | undefined;
  /** Whether a drag toward the anchored edge may dismiss the drawer. */
  swipeToDismiss?: boolean | undefined;
  /** The grabber's accessible name. */
  handleLabel?: string | undefined;
  /** The close button's accessible name. */
  closeLabel?: string | undefined;
  /** How far, in px, a release must have travelled toward the edge to dismiss. */
  dismissThreshold?: number | undefined;
  /** The reduced-motion answer; omitted, the platform's media query decides. */
  reducedMotion?: boolean | undefined;
  /**
   * The places the panel rests on: a fraction of the viewport up to 1, px above it,
   * `"content"` for the panel's own size, or a `"<n>px"`, `"<n>rem"` or `"<n>%"` string.
   */
  snapPoints?: readonly SnapPoint[] | undefined;
  /** The place a host controls. A change settles the panel on it. */
  snapPoint?: SnapPoint | null | undefined;
  /** The place the drawer opens on. Defaults to the first of `snapPoints`. */
  defaultSnapPoint?: SnapPoint | undefined;
  /** Reports every settle on a different place, with the reason it happened. */
  onSnapPointChange?: ((point: SnapPoint, details: SnapChangeDetails) => void) | undefined;
  /** Reports a dismissal the drawer refused: Escape, an outside press or a swipe. */
  onDismissAttempt?: ((details: DismissAttemptDetails) => void) | undefined;
  /** At or below this place the drawer is not modal: the page takes presses and nothing is inert. */
  modalAbove?: SnapPoint | undefined;
  /** Whether a pull away from closing grows the drawer before its content scrolls. */
  expandOnScroll?: boolean | undefined;
  /**
   * The drag driver. `"auto"` picks `"scroll-snap"` on a coarse touch screen, on the
   * bottom side, without `modalAbove` and with `expandOnScroll` left on, so the
   * browser's own scrolling drags the sheet. `"pointer"` drags it with pointer and
   * touch events. `"scroll-snap"` on another side uses the pointer. The driver in
   * use shows as `data-driver` on the panel.
   */
  driver?: "auto" | "pointer" | "scroll-snap" | undefined;
  /** Darkens the document's `theme-color` while the drawer is open. */
  themeColor?: boolean | undefined;
  /** Optional imperative controller for opening/closing with result or payload. */
  controller?: DrawerController<any, any> | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<DrawerPartState>, DrawerPartState> | undefined;
  /** The portalled panel element. */
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** What a snap change reports: why, the event behind it, and `cancel()` to keep the current place. */
export type SnapChangeDetails = {
  readonly reason: "swipe" | "handle-press" | "handle-key" | "content-resize" | "imperative";
  readonly event?: unknown;
  readonly source: unknown;
  readonly cancel: () => void;
  readonly canceled: boolean;
};

/** What a refused dismissal reports. */
export type DismissAttemptDetails = {
  readonly reason: PrimitiveDrawerDismissReason;
  readonly event?: unknown;
  readonly source: unknown;
};

/**
 * The imperative handle for a `<Drawer controller={...}>`: the same overlay
 * controller dialogs and popovers take, so `open({ payload, anchor })` resolves
 * with the close reason and the close part's `value`. It also reads and sets the
 * place the drawer is on: `setSnapPoint` moves an open drawer, and sets the place
 * the next open starts on when it is closed.
 */
export type DrawerController<Payload = unknown, Result = string> = OverlayController<
  Payload,
  Result
> & {
  /** The place the drawer is on, or the one it opens on. */
  getSnapPoint(): SnapPoint | undefined;
  /** Moves an open drawer to a place, or sets the place its next open starts on. */
  setSnapPoint(point: SnapPoint): void;
};

interface DrawerSnapHandlers {
  readonly get: () => SnapPoint | undefined;
  readonly set: (point: SnapPoint) => void;
}

/** The snap handlers a mounted Drawer registered with its controller. */
const drawerSnapHandlers = new WeakMap<object, DrawerSnapHandlers>();

/**
 * What connects a drawer to its triggers and outlets. A controller owns one
 * channel, so a part that is given it connects wherever it renders.
 */
interface DrawerChannel {
  readonly outlets: Set<DrawerOutletEntry>;
  readonly listeners: Set<() => void>;
  /** A press on a trigger of the mounted drawer; undefined while there is none. */
  press: ((options: OverlayOpenOptions<any>, reason: "trigger-press" | "shortcut") => void) | undefined;
}

function createChannel(): DrawerChannel {
  return { outlets: new Set(), listeners: new Set(), press: undefined };
}

const drawerChannels = new WeakMap<object, DrawerChannel>();

function channelOf(controller: object): DrawerChannel {
  let channel = drawerChannels.get(controller);
  if (channel === undefined) {
    channel = createChannel();
    drawerChannels.set(controller, channel);
  }
  return channel;
}

/** Adds an outlet to a channel, and returns the removal that also gives back its styles. */
function addOutlet(channel: DrawerChannel, entry: DrawerOutletEntry): () => void {
  channel.outlets.add(entry);
  announce(channel);
  return () => {
    channel.outlets.delete(entry);
    clearDrawerOutlet(entry);
    announce(channel);
  };
}

function announce(channel: DrawerChannel): void {
  for (const listener of channel.listeners) {
    listener();
  }
}

/** Creates an imperative controller for a `<Drawer controller={...}>`. */
export function createDrawerController<Payload = unknown, Result = string>(): DrawerController<
  Payload,
  Result
> {
  const overlay = createOverlayController<Payload, Result>();
  const controller: DrawerController<Payload, Result> = Object.assign(overlay, {
    getSnapPoint: () => drawerSnapHandlers.get(controller)?.get(),
    setSnapPoint: (point: SnapPoint) => {
      drawerSnapHandlers.get(controller)?.set(point);
    },
  });
  return controller;
}

/** The default places: the panel's own size. */
const DEFAULT_SNAP_POINTS: readonly SnapPoint[] = ["content"];

interface DrawerCompoundScope {
  readonly open: boolean;
  readonly modal: boolean;
  readonly dismissible: boolean;
  readonly initialFocus: "first" | "panel" | "none";
  readonly label: string | undefined;
  readonly side: DrawerSide;
  readonly size: number;
  readonly swipeToDismiss: boolean;
  readonly handleLabel: string;
  readonly closeLabel: string;
  readonly dismissThreshold: number | undefined;
  readonly reducedMotion: boolean | undefined;
  readonly labelling: PanelLabelling;
  readonly backdrop: SurfaceProps | undefined;
  readonly setBackdrop: (next: SurfaceProps | undefined) => void;
  readonly registerPart: () => () => void;
  readonly setOpen: (next: boolean, reason?: PrimitiveDrawerDismissReason) => void;
  readonly close: (returnValue?: string) => void;
  readonly titleId: string;
  readonly descriptionId: string;
  readonly payload: unknown;
  readonly sheet: DrawerSheetOptions;
}

/** The sheet options a Drawer passes its panel, and the outlets a DrawerOutlet registers. */
interface DrawerSheetOptions {
  readonly snapPoints: readonly SnapPoint[];
  readonly defaultSnapPoint: SnapPoint | undefined;
  readonly snapPoint: SnapPoint | null | undefined;
  readonly modalAbove: SnapPoint | undefined;
  readonly expandOnScroll: boolean | undefined;
  readonly driver: "auto" | "pointer" | "scroll-snap" | undefined;
  readonly themeColor: boolean | undefined;
  readonly onSnapPointChange: ((point: SnapPoint, details: SnapChangeDetails) => void) | undefined;
  readonly onDismissAttempt: ((details: DismissAttemptDetails) => void) | undefined;
  readonly outlets: () => readonly DrawerOutletEntry[];
  readonly channel: DrawerChannel;
  /** The trigger that opened the drawer. */
  readonly trigger: () => HTMLElement | null;
  /** The trigger rendered inside the drawer, whether or not it opened it. */
  readonly ownTrigger: { current: HTMLElement | null };
  /** Whether the drawer reads right to left. */
  readonly rtl: boolean;
  /** Hands the panel's api to the drawer, so a controller reaches the engine. */
  readonly bindApi: (api: PrimitiveDrawerApi | null) => void;
}
const DrawerCompoundContext = createContext<DrawerCompoundScope | null>(null);

/** The mounted panel's primitive instance, so a part inside it renders the primitive's own slot. */
type DrawerPanelInstance = HeadlessHandle<PrimitiveDrawerOptions, PrimitiveDrawerState, PrimitiveDrawerApi>;
const DrawerPanelContext = createContext<DrawerPanelInstance | null>(null);

function useDrawerScope(part: string): DrawerCompoundScope {
  return requireScope(useContext(DrawerCompoundContext), part, "Drawer");
}

/** The physical edge: `start` and `end` follow the text direction. */
function sideOf(side: DrawerSide, rtl: boolean): PrimitiveDrawerSide {
  if (side === "start") return rtl ? "right" : "left";
  if (side === "end") return rtl ? "left" : "right";
  return side;
}

function isRtl(element: Element): boolean {
  return getComputedStyle(element).direction === "rtl";
}

const noSubscription = (): (() => void) => () => {};
const ltr = (): boolean => false;

/**
 * Whether the drawer reads right to left. The panel is portalled out of the
 * host's subtree, so the direction comes from the trigger, and from the page when
 * there is none. A closing drawer keeps the direction it opened with.
 */
function useDrawerRtl(open: boolean, trigger: () => HTMLElement | null): boolean {
  const held = useRef(false);
  return useSyncExternalStore(
    noSubscription,
    () => {
      if (open) held.current = isRtl(trigger() ?? document.documentElement);
      return held.current;
    },
    ltr,
  );
}

function focusOf(initialFocus: DrawerProps["initialFocus"]): "first" | "panel" | "none" {
  return initialFocus === "panel" || initialFocus === "none" ? initialFocus : "first";
}

const CLOSED_OVERLAY: OverlayControllerState<unknown> = { open: false, payload: undefined, anchor: null };

/** A controller's state, as a render reads it; the closed state without one. */
function useControllerState(controller: DrawerController<any, any> | undefined): OverlayControllerState<unknown> {
  return useSyncExternalStore(
    (listener) => (controller === undefined ? () => {} : controller._subscribe(listener)),
    () => (controller === undefined ? CLOSED_OVERLAY : controller._getState()),
    () => CLOSED_OVERLAY,
  );
}

/** The keys of the trigger a DrawerShortcut sits in. */
const DrawerShortcutContext = createContext<string>("");

export type DrawerTriggerProps<Payload = unknown> = Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly ref?: Ref<HTMLElement> | undefined;
  /** Connects the trigger to the drawer with this controller, from anywhere on the page. */
  readonly controller?: DrawerController<Payload, any> | undefined;
  /** Data for the content's render function. It needs a controller. */
  readonly payload?: Payload | undefined;
  /** A keyboard shortcut that presses the trigger, like "mod+g"; a DrawerShortcut inside shows it. */
  readonly shortcut?: string | undefined;
};

/** Opens the drawer, or closes one that is open: the enclosing drawer, or the `controller`'s. */
export function DrawerTrigger<Payload = unknown>(props: DrawerTriggerProps<Payload>): ReactElement {
  const { children, onClick, controller, payload, shortcut, ref, ...rest } = props;
  const ctx = useContext(DrawerCompoundContext);
  if (ctx === null && controller === undefined) {
    throw new Error("<DrawerTrigger> must be rendered inside <Drawer> or passed a controller.");
  }
  useCompoundPart(ctx?.registerPart ?? noRegistration);
  const element = useRef<HTMLElement | null>(null);
  const remote = useControllerState(controller);
  const single =
    isValidElement(children) && children.type !== Fragment
      ? (children as ReactElement<Record<string, unknown>>)
      : undefined;
  const hostRefs = useRef<readonly unknown[]>([]);
  hostRefs.current = [ref, single?.props["ref"]];
  const ownTrigger = controller === undefined ? ctx?.sheet.ownTrigger : undefined;
  const setRef = useCallback((node: HTMLElement | null): void => {
    element.current = node;
    if (ownTrigger !== undefined) ownTrigger.current = node;
    for (const host of hostRefs.current) assignRef(host as Ref<unknown> | undefined, node);
  }, [ownTrigger]);
  const channel = controller === undefined ? ctx?.sheet.channel : channelOf(controller);
  const press = (reason: "trigger-press" | "shortcut"): void => {
    channel?.press?.({ anchor: element.current, ...("payload" in props ? { payload } : {}) }, reason);
  };
  useShortcut(shortcut, () => press("shortcut"), { layer: element });
  const hint = useShortcutHint(shortcut);
  // Several triggers can share a controller: the one that opened the drawer is expanded.
  const open =
    controller === undefined ? ctx?.open === true : remote.open && (remote.anchor === null || remote.anchor === element.current);
  const attrs = {
    "data-slot": "drawer-trigger",
    "aria-haspopup": "dialog",
    "aria-expanded": open ? "true" : "false",
    "data-state": open ? "open" : "closed",
    ...(hint.ariaKeyshortcuts === "" ? {} : { "aria-keyshortcuts": hint.ariaKeyshortcuts }),
  } as const;
  const trigger = single ? (
    cloneElement(single, {
      ...rest,
      ...attrs,
      ref: setRef,
      onClick: (event: unknown) => {
        press("trigger-press");
        (single.props["onClick"] as ((event: unknown) => void) | undefined)?.(event);
      },
    })
  ) : (
    <button
      {...rest}
      {...attrs}
      ref={setRef}
      type="button"
      onClick={(event) => {
        press("trigger-press");
        onClick?.(event);
      }}
    >
      {children}
    </button>
  );
  return shortcut === undefined ? (
    trigger
  ) : (
    <DrawerShortcutContext.Provider value={shortcut}>{trigger}</DrawerShortcutContext.Provider>
  );
}
DrawerTrigger.displayName = "DrawerTrigger";

const noRegistration = (): (() => void) => () => {};

/** The keys of the trigger it sits in, formatted for the platform and hidden from assistive technology. */
export function DrawerShortcut({ children, ...rest }: ComponentPropsWithoutRef<"kbd">): ReactElement {
  const { text } = useShortcutHint(useContext(DrawerShortcutContext));
  return (
    <kbd aria-hidden="true" data-slot="drawer-shortcut" {...rest}>
      {children ?? text}
    </kbd>
  );
}
DrawerShortcut.displayName = "DrawerShortcut";

/** The backdrop's className, style and data attributes, handed to the drawer's backdrop. */
export function DrawerBackdrop(props: {
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}): ReactNode {
  const ctx = useDrawerScope("DrawerBackdrop");
  useCompoundPart(ctx.registerPart);
  useSurfaceRegistration(ctx.setBackdrop, props);
  return null;
}
DrawerBackdrop.displayName = "DrawerBackdrop";

/** The panel: mounts the drawer and its backdrop with the host's content inside. */
export function DrawerContent(props: {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly open: boolean;
        /** The page stays usable: the drawer is not modal, or rests at or below `modalAbove`. */
        readonly interactive: boolean;
        /** What the controller or the trigger opened the drawer with. */
        readonly payload: any;
      }) => ReactNode);
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly side?: DrawerSide | undefined;
  readonly size?: number | undefined;
  readonly label?: string | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}): ReactNode {
  const ctx = useDrawerScope("DrawerContent");
  useCompoundPart(ctx.registerPart);
  const { children, className, style, side, size, label, ...rest } = props;
  const ids = ctx.labelling.ids;

  const handle = usePrimitive(drawerPrimitive, {
    open: ctx.open,
    modal: ctx.modal,
    dismissible: ctx.dismissible,
    initialFocus: ctx.initialFocus,
    label: label ?? ctx.label ?? "Drawer",
    description: "",
    side: sideOf(side ?? ctx.side, ctx.sheet.rtl),
    size: size ?? ctx.size,
    swipeToDismiss: ctx.swipeToDismiss,
    handleLabel: ctx.handleLabel,
    closeLabel: ctx.closeLabel,
    ...(ctx.dismissThreshold === undefined ? {} : { dismissThreshold: ctx.dismissThreshold }),
    ...(ctx.reducedMotion === undefined ? {} : { reducedMotion: ctx.reducedMotion }),
    ...sheetPrimitiveOptions(ctx.sheet),
    onOpenChange: (next, reason) => ctx.setOpen(next, reason),
  });

  const bindApi = ctx.sheet.bindApi;
  useEffect(() => {
    bindApi(handle.api);
    return () => bindApi(null);
  }, [bindApi, handle.api]);

  const backdrop = usePart(
    handle,
    "backdrop",
    {
      ...ctx.backdrop?.attrs,
      ...(ctx.backdrop?.className === undefined ? {} : { className: ctx.backdrop.className }),
      ...(ctx.backdrop?.style === undefined ? {} : { style: ctx.backdrop.style }),
    },
    undefined,
    { portal: true },
  );
  const panel = usePart<DrawerPartState>(
    handle,
    "root",
    {
      ...pickDOMAttrs(rest),
      ...panelLabelAttrs(ids),
      ...(className === undefined ? {} : { className }),
      ...(style === undefined ? {} : { style }),
      children: createElement(
        DrawerPanelContext.Provider,
        { value: handle },
        typeof children === "function"
          ? children({ open: ctx.open, interactive: !ctx.modal || handle.state["interactive"] === true, payload: ctx.payload })
          : (children ?? null),
      ),
    },
    undefined,
    { portal: false },
  );
  return createElement(Fragment, null, backdrop, wrapInViewport(handle, panel, ctx.sheet.rtl));
}
DrawerContent.displayName = "DrawerContent";

/**
 * The sheet's viewport: the fixed layer the panel sits in, which the layer
 * promotes to the top layer. Without a viewport part, the panel is rendered as it
 * is, which is what a drawer without sheet mode is.
 */
function wrapInViewport(handle: DrawerPanelInstance, panel: ReactNode, rtl: boolean): ReactNode {
  const viewport = usePart(handle, "viewport", { ...(rtl ? { dir: "rtl" } : {}), children: panel }, undefined, {
    portal: true,
  });
  return viewport ?? panel;
}

/** The primitive options a sheet drawer passes: the places, the callbacks, the outlets. */
function sheetPrimitiveOptions(sheet: DrawerSheetOptions): Partial<PrimitiveDrawerOptions> {
  return {
    trigger: sheet.trigger,
    sheet: drawerSheet,
    snapPoints: sheet.snapPoints,
    ...(sheet.defaultSnapPoint === undefined ? {} : { defaultSnapPoint: sheet.defaultSnapPoint }),
    ...(sheet.snapPoint === undefined ? {} : { snapPoint: sheet.snapPoint }),
    ...(sheet.modalAbove === undefined ? {} : { modalAbove: sheet.modalAbove }),
    ...(sheet.expandOnScroll === undefined ? {} : { expandOnScroll: sheet.expandOnScroll }),
    ...(sheet.driver === undefined ? {} : { driver: sheet.driver }),
    ...(sheet.themeColor === undefined ? {} : { themeColor: sheet.themeColor }),
    ...(sheet.onSnapPointChange === undefined
      ? {}
      : { onSnapPointChange: sheet.onSnapPointChange as PrimitiveDrawerOptions["onSnapPointChange"] & object }),
    ...(sheet.onDismissAttempt === undefined
      ? {}
      : { onDismissAttempt: sheet.onDismissAttempt as PrimitiveDrawerOptions["onDismissAttempt"] & object }),
    outlets: sheet.outlets,
  };
}

export function DrawerTitle({ children, ...rest }: ComponentPropsWithoutRef<"h2">): ReactElement {
  const ctx = useContext(DrawerCompoundContext);
  const id = rest.id ?? ctx?.titleId;
  usePanelLabel(ctx?.labelling, "title", id);
  return (
    <h2 {...rest} id={id} data-part="title" data-slot="drawer-title">
      {children}
    </h2>
  );
}
DrawerTitle.displayName = "DrawerTitle";

export function DrawerDescription({
  children,
  ...rest
}: ComponentPropsWithoutRef<"p">): ReactElement {
  const ctx = useContext(DrawerCompoundContext);
  const id = rest.id ?? ctx?.descriptionId;
  usePanelLabel(ctx?.labelling, "description", id);
  return (
    <p {...rest} id={id} data-part="description">
      {children}
    </p>
  );
}
DrawerDescription.displayName = "DrawerDescription";

export function DrawerHandle(props: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactNode {
  const panel = useContext(DrawerPanelContext);
  if (panel === null) {
    return DrawerParts.DrawerHandlePart(props);
  }
  return createElement(DrawerGrabber, { panel, props });
}
DrawerHandle.displayName = "DrawerHandle";

/** The primitive's grabber, rendered from the panel's own instance. */
function DrawerGrabber({
  panel,
  props,
}: {
  readonly panel: DrawerPanelInstance;
  readonly props: Record<string, unknown>;
}): ReactNode {
  return usePart(panel, "handle", props);
}

/**
 * An element outside the panel that follows the drawer: its keyframes are
 * interpolated by the drawer's progress while it moves. It is connected to the
 * drawer whose `controller` it is given, or to the enclosing drawer without one.
 */
export function DrawerOutlet({
  children,
  controller,
  keyframes,
  ...rest
}: ComponentPropsWithoutRef<"div"> & {
  /** The drawer's controller, which connects the outlet to that drawer. */
  readonly controller?: DrawerController<any, any> | undefined;
  /** Values per property, from the first to the last as the drawer closes to opens. */
  readonly keyframes?: Readonly<Record<string, readonly number[]>> | undefined;
}): ReactElement {
  const ctx = useContext(DrawerCompoundContext);
  const ref = useRef<HTMLDivElement>(null);
  const frames = useRef(keyframes ?? {});
  frames.current = keyframes ?? {};
  const channel = controller !== undefined ? channelOf(controller) : ctx?.sheet.channel;
  useEffect(() => {
    if (channel === undefined || ref.current === null) {
      return;
    }
    const entry: DrawerOutletEntry = {
      element: ref.current,
      get keyframes() {
        return frames.current;
      },
    };
    return addOutlet(channel, entry);
  }, [channel]);
  return createElement(
    "div",
    {
      ...rest,
      ref,
      "data-slot": "drawer-outlet",
      "data-state": ctx?.open ? "open" : "closed",
      "data-open": ctx?.open ? "" : undefined,
    },
    children,
  );
}
DrawerOutlet.displayName = "DrawerOutlet";

export type DrawerCloseState = {
  /** The action is still running; the drawer waits for it. */
  readonly pending: boolean;
  /** Why the last action failed, or undefined. */
  readonly error: unknown;
};

export function DrawerClose({
  children,
  value,
  action,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type" | "action"> & {
  readonly value?: string | undefined;
  /** Runs first; a Promise keeps the drawer open until it settles. */
  readonly action?: ((event: Event) => unknown) | undefined;
  readonly children?: ReactNode | ((state: DrawerCloseState) => ReactNode) | undefined;
}): ReactNode {
  const ctx = useContext(DrawerCompoundContext);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const state: DrawerCloseState = { pending, error };
  const content = typeof children === "function" ? children(state) : (children ?? "Close");
  const press = (event: React.MouseEvent<HTMLButtonElement>): void => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (action === undefined) {
      ctx?.close(value);
      return;
    }
    // One action at a time: a second press while the first is waiting does nothing.
    if (pending) {
      event.preventDefault();
      return;
    }
    let outcome: unknown;
    try {
      outcome = action(event.nativeEvent);
    } catch (reason) {
      setError(reason);
      return;
    }
    setError(undefined);
    if (outcome === undefined || (typeof outcome !== "object" && typeof outcome !== "function")) {
      ctx?.close(value);
      return;
    }
    setPending(true);
    Promise.resolve(outcome).then(
      () => {
        setPending(false);
        ctx?.close(value);
      },
      (reason: unknown) => {
        setPending(false);
        setError(reason);
      },
    );
  };
  if (ctx === null) {
    return DrawerParts.DrawerClosePart({ children: content, onClick: press, ...rest });
  }
  return (
    <button
      {...rest}
      type="button"
      data-part="close"
      data-pending={pending ? "" : undefined}
      aria-busy={pending ? "true" : undefined}
      onClick={press}
    >
      {content}
    </button>
  );
}

/** The whole drawer, without parts: the panel's chrome from props, `children` as its content. */
function DrawerWhole(
  props: Omit<DrawerProps, "open" | "defaultOpen" | "controller" | "onOpenChange"> & {
    readonly open: boolean;
    readonly onOpenChange: (open: boolean, reason: PrimitiveDrawerDismissReason) => void;
    readonly sheet: DrawerSheetOptions;
  },
): ReactNode {
  const {
    open,
    modal = true,
    dismissible = true,
    initialFocus,
    label = "Drawer",
    id,
    description = "",
    children,
    onOpenChange,
    side = "bottom",
    size = 0,
    swipeToDismiss = true,
    handleLabel = "Drag to close",
    closeLabel = "Close",
    dismissThreshold,
    reducedMotion,
    className,
    style,
    render,
    ref,
    sheet,
    ...element
  } = props;

  const descriptionChildren = descriptionChannel(children);

  const handle = usePrimitive(drawerPrimitive, definedProps({
    open,
    modal,
    dismissible,
    initialFocus: focusOf(initialFocus),
    label,
    id,
    description,
    side: sideOf(side, sheet.rtl),
    size,
    swipeToDismiss,
    handleLabel,
    closeLabel,
    dismissThreshold,
    reducedMotion,
    ...sheetPrimitiveOptions(sheet),
    onOpenChange,
  }) as Partial<PrimitiveDrawerOptions>);

  const bindApi = sheet.bindApi;
  useEffect(() => {
    bindApi(handle.api);
    return () => bindApi(null);
  }, [bindApi, handle.api]);

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, and a part the options exclude renders null.
  const backdropPart = usePart(handle, "backdrop", {}, undefined, {
    portal: true,
  });
  const content = usePart(handle, "content", {
    children: descriptionChildren === undefined ? (children as ReactNode) : null,
  });
  const panelContent = usePart(handle, "panel-content", {});
  const title = usePart(handle, "title", { children: label });
  const descriptionPart = usePart(handle, "description", { children: description });
  const grabber = usePart(handle, "handle", {});
  const close = usePart(handle, "close", { children: "×" });

  const panel = usePart<DrawerPartState>(
    handle,
    "root",
    {
      ...element,
      className,
      style,
      ...(ref === undefined ? {} : { ref }),
      children: createElement(
        Fragment,
        null,
        grabber,
        content,
        panelContent,
        title,
        descriptionPart,
        // Description children render after the chrome; React content already
        // lives in the slot.
        descriptionChildren === undefined ? null : descriptionNodes(descriptionChildren),
        close,
      ),
    },
    render,
    { portal: false },
  );

  return createElement(Fragment, null, backdropPart, wrapInViewport(handle, panel, sheet.rtl));
}

/**
 * A drawer: a panel that slides in from one edge of the viewport.
 *
 * Written with parts (a trigger, a content, a title...) the root publishes its
 * state through context and DrawerContent mounts the panel, so a part works at
 * any depth. Written without parts it is the whole drawer, with `children` as
 * the panel's content. useCompoundShape tells the two apart.
 */
export function Drawer(props: DrawerProps): ReactNode {
  const {
    open: controlledOpen,
    defaultOpen = false,
    controller,
    onOpenChange,
    onOpenChangeComplete,
    snapPoints = DEFAULT_SNAP_POINTS,
    snapPoint,
    defaultSnapPoint,
    onSnapPointChange,
    onDismissAttempt,
    modalAbove,
    expandOnScroll,
    driver,
    themeColor,
    ...whole
  } = props;
  const {
    modal = true,
    dismissible = true,
    initialFocus,
    label,
    side = "bottom",
    size = 0,
    swipeToDismiss = true,
    handleLabel = "Drag to close",
    closeLabel = "Close",
    dismissThreshold,
    reducedMotion,
    children,
  } = whole;
  const shape = useCompoundShape(children);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  useOpenChangeComplete(open, onOpenChangeComplete);
  const titleId = "ui-drawer-title-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const descriptionId = "ui-drawer-desc-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const labelling = usePanelLabelling();
  const [backdrop, setBackdrop] = useRegisteredSurface();
  const [, setOutletsVersion] = useState(0);
  const localChannel = useRef<DrawerChannel | null>(null);
  localChannel.current ??= createChannel();
  const channel = controller !== undefined ? channelOf(controller) : localChannel.current;
  // The panel's api, once it is mounted; and a place a controller chose before that.
  const apiRef = useRef<PrimitiveDrawerApi | null>(null);
  const pendingPlace = useRef<SnapPoint | undefined>(undefined);
  const latestSnaps = useRef({ snapPoints, defaultSnapPoint });
  latestSnaps.current = { snapPoints, defaultSnapPoint };
  const bindApi = useCallback((api: PrimitiveDrawerApi | null) => {
    apiRef.current = api;
    if (api !== null && pendingPlace.current !== undefined) {
      const place = pendingPlace.current;
      pendingPlace.current = undefined;
      api.snapTo(place);
    }
  }, []);
  useEffect(() => {
    const listener = (): void => setOutletsVersion((version) => version + 1);
    channel.listeners.add(listener);
    return () => {
      channel.listeners.delete(listener);
    };
  }, [channel]);

  const report = (next: boolean, reason: string, returnValue?: unknown): void => {
    if (controlledOpen === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next, reason as PrimitiveDrawerDismissReason);
    if (controller) {
      controller._setState({ ...controller._getState(), open: next });
      if (!next) controller._resolve(reason, returnValue);
    }
  };
  const latest = useRef({ open, report });
  latest.current = { open, report };
  const setOpen = useCallback(
    (next: boolean, reason: PrimitiveDrawerDismissReason = "imperative") => {
      latest.current.report(next, reason);
    },
    [],
  );
  const closeWithResult = useCallback((returnValue?: string) => {
    latest.current.report(false, "close-press", returnValue);
  }, []);

  const overlay = useControllerState(controller);
  const triggerRef = useRef<HTMLElement | null>(null);
  const currentTrigger = useCallback(() => triggerRef.current, []);
  const ownTrigger = useRef<HTMLElement | null>(null);
  const rtl = useDrawerRtl(open, () => triggerRef.current ?? ownTrigger.current);

  useLayoutEffect(() => {
    // Takes the anchor and payload of an open, for the content and for the focus to return to.
    const take = (options: OverlayOpenOptions<any> | undefined): void => {
      triggerRef.current = options?.anchor instanceof HTMLElement ? options.anchor : null;
      if (controller === undefined) return;
      const state = controller._getState();
      controller._setState({
        open: state.open,
        payload: options !== undefined && "payload" in options ? options.payload : state.payload,
        anchor: triggerRef.current,
      });
    };
    const request = (options: OverlayOpenOptions<any> | undefined, reason: string): void => {
      const { open: isOpen, report } = latest.current;
      const anchor = options?.anchor ?? null;
      if (isOpen && (anchor === null || triggerRef.current === null || anchor === triggerRef.current)) {
        report(false, reason);
        return;
      }
      // Another trigger of an open drawer hands it its own payload and keeps it open.
      take(options);
      if (!isOpen) report(true, reason);
    };
    channel.press = request;
    const detach = controller?._attach({
      open: (options) => {
        take(options);
        latest.current.report(true, "imperative");
      },
      close: (returnValue, reason = "imperative") =>
        latest.current.report(false, reason, returnValue),
      toggle: (options) => request(options, "imperative"),
    });
    return () => {
      if (channel.press === request) channel.press = undefined;
      detach?.();
    };
  }, [controller, channel]);

  const sheet: DrawerSheetOptions = {
    snapPoints,
    defaultSnapPoint,
    snapPoint,
    modalAbove,
    expandOnScroll,
    driver,
    themeColor,
    onSnapPointChange,
    onDismissAttempt,
    outlets: () => [...channel.outlets],
    channel,
    trigger: currentTrigger,
    ownTrigger,
    rtl,
    bindApi,
  };

  useEffect(() => {
    if (!controller) return;
    drawerSnapHandlers.set(controller, {
      get: () => (apiRef.current !== null ? apiRef.current.snapPointNow() : pendingPlace.current ?? latestSnaps.current.defaultSnapPoint ?? latestSnaps.current.snapPoints[0]),
      set: (point) => {
        if (apiRef.current !== null) {
          apiRef.current.snapTo(point);
        } else {
          pendingPlace.current = point;
        }
      },
    });
    return () => {
      drawerSnapHandlers.delete(controller);
    };
  }, [controller]);

  return createElement(
    DrawerCompoundContext.Provider,
    {
      value: {
        open,
        modal,
        dismissible,
        initialFocus: focusOf(initialFocus),
        label,
        side,
        size,
        swipeToDismiss,
        handleLabel,
        closeLabel,
        dismissThreshold,
        reducedMotion,
        labelling,
        backdrop,
        setBackdrop,
        registerPart: shape.register,
        setOpen,
        close: closeWithResult,
        titleId,
        descriptionId,
        payload: overlay.payload,
        sheet,
      },
    },
    shape.compound
      ? (children as ReactNode)
      : createElement(DrawerWhole, { ...whole, open, onOpenChange: setOpen, sheet }),
  );
}

Drawer.displayName = "Drawer";

/**
 * The props a sheet drawer takes: the sheet's own, with the edge narrowed to a
 * side and the list of places replaced by the one place a drawer rests on.
 */
export type SheetDrawerProps = Omit<SheetProps, "side" | "detents"> & {
  /** The edge it comes from. A drawer has no top/bottom reading. */
  side?: "left" | "right" | undefined;
  /** The one place it rests on. `"content"` is its own measured size. */
  detent?: SheetDetent | undefined;
};

/**
 * A sheet configured as a drawer: one side, one place.
 *
 * It is `<Sheet>` - the same primitive, the same layer, focus trap, drag and
 * hand-off - and the two lines below are the whole difference. That is the
 * point: a side panel is a sheet whose edge is fixed and whose list of places
 * has one entry, so there is nothing to re-implement and nothing to keep in
 * sync.
 */
export function SheetDrawer(props: SheetDrawerProps): ReactElement {
  const { side = "right", detent = "content", ...rest } = props;
  return createElement(Sheet, { ...rest, side, detents: [detent] });
}

SheetDrawer.displayName = "SheetDrawer";

// The reason a drawer or a sheet closed, widened with the gesture that is its own.
export type { SheetDismissReason } from "./sheet";

// The compatibility names for this entry.
export * from "./compat/drawer";
