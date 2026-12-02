/**
 * @stable
 */
// The React adapter for the drawer primitive.
//
// `drawerPrimitive` owns the open value, the reasons, the panel/title/description
// attributes, the side, the inline size and the follow offset of a swipe; React
// owns every element. Markup is the view-based component's:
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
// What stays here, because the kernel has no element (plan W1-11):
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
//   after the chrome, exactly as the view-based adapter arranged them.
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
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { Child, LayerPhase } from "@bevelo/core";
import { drawerPrimitive } from "@bevelo/core/primitives/drawer";
import type {
  PrimitiveDrawerDismissReason,
  PrimitiveDrawerSide,
} from "@bevelo/core/primitives/drawer";
import type { SheetDetent } from "@bevelo/core/foundation/popups";
import { descriptionNodes } from "./describe";
import { descriptionChannel } from "./slot-content";
import { Sheet } from "./sheet";
import type { SheetProps } from "./sheet";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";
import * as DrawerParts from "./drawer-parts";
import {
  createOverlayController,
  nodeText,
  pickDOMAttrs,
} from "./compound/_helpers";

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
  /** The viewport edge the drawer is anchored to. */
  side?: DrawerSide | undefined;
  /** Snap detents (e.g. [0.25, 0.5, 0.9]). */
  snapPoints?: readonly number[] | undefined;
  /** Starting snap detent. */
  defaultSnapPoint?: number | undefined;
  /** Fraction above which backdrop becomes modal. */
  modalAbove?: number | undefined;
  /** Expand snap height while scrolling inner content. */
  expandOnScroll?: boolean | undefined;
  /** Prevent edge swipe gestures from opening/closing the drawer. */
  preventEdgeSwipe?: boolean | undefined;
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

export interface DrawerController<Payload = unknown, Result = string> {
  open(payload?: Payload): Promise<{ readonly returnValue?: Result | undefined }>;
  close(returnValue?: Result): void;
  toggle(): void;
  readonly _attach: (api: {
    readonly open: (payload?: Payload) => void;
    readonly close: (returnValue?: Result) => void;
    readonly toggle: () => void;
  }) => () => void;
}

/** Creates an imperative controller for a `<Drawer controller={...}>`. */
export function createDrawerController<Payload = unknown, Result = string>(): DrawerController<
  Payload,
  Result
> {
  const base = createOverlayController();
  let pendingResolve: ((res: { readonly returnValue?: Result | undefined }) => void) | null = null;
  let attached:
    | {
        readonly open: (payload?: Payload) => void;
        readonly close: (returnValue?: Result) => void;
        readonly toggle: () => void;
      }
    | undefined;
  return {
    open(payload?: Payload) {
      attached?.open(payload);
      if (!attached) base.open();
      return new Promise<{ readonly returnValue?: Result | undefined }>((resolve) => {
        pendingResolve?.({});
        pendingResolve = resolve;
      });
    },
    close(returnValue?: Result) {
      attached?.close(returnValue);
      if (!attached) base.close();
      const done = pendingResolve;
      pendingResolve = null;
      done?.({ ...(returnValue === undefined ? {} : { returnValue }) });
    },
    toggle() {
      attached?.toggle();
      if (!attached) base.toggle();
    },
    _attach(api) {
      attached = api;
      const unbind = base._attach({
        open: () => api.open(),
        close: () => api.close(),
        toggle: () => api.toggle(),
      });
      return () => {
        attached = undefined;
        unbind();
      };
    },
  };
}

interface DrawerCompoundScope {
  readonly open: boolean;
  readonly toggle: () => void;
  readonly close: (returnValue?: string) => void;
  readonly titleId: string;
  readonly descriptionId: string;
}
const DrawerCompoundContext = createContext<DrawerCompoundScope | null>(null);

function findDrawerPart(
  node: ReactNode,
  target: unknown,
): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(node)) {
    for (const c of node) {
      const hit = findDrawerPart(c as ReactNode, target);
      if (hit) return hit;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const el = node as ReactElement<Record<string, unknown>>;
  if (el.type === target) return el;
  if (el.type === Fragment) return findDrawerPart(el.props["children"] as ReactNode, target);
  return undefined;
}

export function DrawerTrigger({
  children,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactElement {
  const ctx = useContext(DrawerCompoundContext);
  if (ctx === null) {
    throw new Error("<DrawerTrigger> must be rendered inside <Drawer>.");
  }
  const single =
    isValidElement(children) && children.type !== Fragment
      ? (children as ReactElement<Record<string, unknown>>)
      : undefined;
  if (single) {
    return cloneElement(single, {
      ...rest,
      "aria-haspopup": "dialog",
      "aria-expanded": ctx.open ? "true" : "false",
      onClick: (e: unknown) => {
        ctx.toggle();
        (single.props["onClick"] as ((ev: unknown) => void) | undefined)?.(e);
      },
    });
  }
  return (
    <button
      {...rest}
      type="button"
      aria-haspopup="dialog"
      aria-expanded={ctx.open ? "true" : "false"}
      onClick={(e) => {
        ctx.toggle();
        onClick?.(e);
      }}
    >
      {children}
    </button>
  );
}
DrawerTrigger.displayName = "DrawerTrigger";

export function DrawerBackdrop(_props: {
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}): ReactNode {
  return null;
}
DrawerBackdrop.displayName = "DrawerBackdrop";

export function DrawerContent(_props: {
  readonly children?:
    | ReactNode
    | ((state: { readonly open: boolean; readonly interactive: boolean }) => ReactNode);
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly side?: DrawerSide | undefined;
  readonly size?: number | undefined;
  readonly label?: string | undefined;
  readonly initialFocus?: "first" | "panel" | "none" | string | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}): ReactNode {
  return null;
}
DrawerContent.displayName = "DrawerContent";

export function DrawerTitle({ children, ...rest }: ComponentPropsWithoutRef<"h2">): ReactElement {
  const ctx = useContext(DrawerCompoundContext);
  return (
    <h2 {...rest} id={rest.id ?? ctx?.titleId} data-part="title">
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
  return (
    <p {...rest} id={rest.id ?? ctx?.descriptionId} data-part="description">
      {children}
    </p>
  );
}
DrawerDescription.displayName = "DrawerDescription";

export function DrawerHandle(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const ctx = useContext(DrawerCompoundContext);
  if (ctx === null) {
    return DrawerParts.DrawerHandle(props as never);
  }
  return createElement("div", { "data-part": "handle", ...props });
}

export function DrawerOutlet({
  keyframes: _keyframes,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & {
  readonly keyframes?: Record<string, unknown> | undefined;
}): ReactElement {
  const ctx = useContext(DrawerCompoundContext);
  return createElement(
    "div",
    {
      ...rest,
      "data-slot": "drawer-outlet",
      "data-state": ctx?.open ? "open" : "closed",
      "data-open": ctx?.open ? "" : undefined,
    },
    children,
  );
}
DrawerOutlet.displayName = "DrawerOutlet";

export function DrawerClose({
  children,
  value,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly value?: string | undefined;
}): ReactNode {
  const ctx = useContext(DrawerCompoundContext);
  if (ctx === null) {
    return DrawerParts.DrawerClose({ children, onClick, ...rest } as never);
  }
  return (
    <button
      {...rest}
      type="button"
      data-part="close"
      onClick={(e) => {
        ctx.close(value);
        onClick?.(e);
      }}
    >
      {children ?? "Close"}
    </button>
  );
}

function DrawerCompound(props: DrawerProps): ReactElement {
  const {
    open: controlledOpen,
    defaultOpen = false,
    modal = true,
    dismissible = true,
    initialFocus: initialFocusProp = "first",
    label: labelProp,
    side: sideProp = "right",
    size: sizeProp = 0,
    snapPoints,
    defaultSnapPoint,
    modalAbove,
    expandOnScroll: _expandOnScroll,
    preventEdgeSwipe: _preventEdgeSwipe,
    swipeToDismiss = true,
    handleLabel = "Drag to close",
    closeLabel = "Close",
    dismissThreshold,
    reducedMotion,
    controller,
    onOpenChange,
    children,
  } = props;
  const initialFocus =
    initialFocusProp === "first" || initialFocusProp === "panel" || initialFocusProp === "none"
      ? initialFocusProp
      : "first";
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const titleId = "ui-drawer-title-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const descriptionId = "ui-drawer-desc-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const contentPart = findDrawerPart(children as ReactNode, DrawerContent);
  const backdropPart = findDrawerPart(children as ReactNode, DrawerBackdrop);
  const titlePart = findDrawerPart(contentPart?.props["children"] as ReactNode, DrawerTitle);
  const label =
    (typeof contentPart?.props["label"] === "string" ? contentPart.props["label"] : undefined) ??
    labelProp ??
    (titlePart ? nodeText(titlePart.props["children"] as ReactNode) : "Drawer");

  const rawSide = (contentPart?.props["side"] as DrawerSide | undefined) ?? sideProp;
  const side: PrimitiveDrawerSide =
    rawSide === "start" ? "left" : rawSide === "end" ? "right" : rawSide;
  const size = (contentPart?.props["size"] as number | undefined) ?? sizeProp;

  const setOpen = useCallback(
    (next: boolean, reason: PrimitiveDrawerDismissReason = "imperative") => {
      if (controlledOpen === undefined) setUncontrolledOpen(next);
      onOpenChange?.(next, reason);
    },
    [controlledOpen, onOpenChange],
  );

  const closeWithResult = useCallback(
    (returnValue?: string) => {
      setOpen(false, "close-press");
      if (controller && returnValue !== undefined) {
        // Resolve any pending promise opened through createDrawerController.
        queueMicrotask(() => controller.close(returnValue));
      } else if (controller) {
        queueMicrotask(() => controller.close(undefined));
      }
    },
    [setOpen, controller],
  );

  const latest = useRef({ open, setOpen });
  latest.current = { open, setOpen };
  useEffect(() => {
    if (!controller) return;
    return controller._attach({
      open: () => latest.current.setOpen(true),
      close: () => latest.current.setOpen(false, "close-press"),
      toggle: () => latest.current.setOpen(!latest.current.open),
    });
  }, [controller]);

  const handle = usePrimitive(drawerPrimitive, {
    open,
    modal,
    dismissible,
    initialFocus,
    label,
    description: "",
    side,
    size,
    swipeToDismiss,
    handleLabel,
    closeLabel,
    ...(dismissThreshold === undefined ? {} : { dismissThreshold }),
    ...(reducedMotion === undefined ? {} : { reducedMotion }),
    onOpenChange: (next, reason) => setOpen(next, reason),
  });

  const backdrop = usePart(
    handle as never,
    "backdrop",
    {
      ...pickDOMAttrs(backdropPart?.props),
      ...(typeof backdropPart?.props["className"] === "string"
        ? { className: backdropPart.props["className"] }
        : {}),
      ...(backdropPart?.props["style"]
        ? { style: backdropPart.props["style"] as CSSProperties }
        : {}),
    },
    undefined,
    { portal: true },
  );
  const rawContentChildren = contentPart?.props["children"] as
    | ReactNode
    | ((state: { readonly open: boolean; readonly interactive: boolean }) => ReactNode)
    | undefined;
  const resolvedContentChildren =
    typeof rawContentChildren === "function"
      ? rawContentChildren({
          open,
          interactive:
            !modal ||
            (modalAbove !== undefined &&
              (defaultSnapPoint ?? snapPoints?.[0] ?? 1) <= modalAbove),
        })
      : (rawContentChildren ?? null);

  const panel = usePart<DrawerPartState>(
    handle as never,
    "root",
    {
      ...pickDOMAttrs(contentPart?.props),
      ...(typeof contentPart?.props["className"] === "string"
        ? { className: contentPart.props["className"] }
        : {}),
      ...(contentPart?.props["style"]
        ? { style: contentPart.props["style"] as CSSProperties }
        : {}),
      children: resolvedContentChildren,
    },
    undefined,
    { portal: true },
  );

  return createElement(
    DrawerCompoundContext.Provider,
    {
      value: {
        open,
        toggle: () => setOpen(!open),
        close: closeWithResult,
        titleId,
        descriptionId,
      },
    },
    createElement(Fragment, null, children as ReactNode, backdrop, panel),
  );
}

export function Drawer(props: DrawerProps): ReactNode {
  const {
    open,
    defaultOpen,
    modal = true,
    dismissible = true,
    initialFocus: initialFocusProp = "first",
    label = "Drawer",
    id,
    description = "",
    children,
    onOpenChange,
    side: sideProp = "right",
    size = 0,
    snapPoints: _snapPoints,
    defaultSnapPoint: _defaultSnapPoint,
    modalAbove: _modalAbove,
    expandOnScroll: _expandOnScroll,
    preventEdgeSwipe: _preventEdgeSwipe,
    swipeToDismiss = true,
    handleLabel = "Drag to close",
    closeLabel = "Close",
    dismissThreshold,
    reducedMotion,
    controller: _controller,
    className,
    style,
    render,
    ref,
    ...element
  } = props;
  const initialFocus =
    initialFocusProp === "first" || initialFocusProp === "panel" || initialFocusProp === "none"
      ? initialFocusProp
      : "first";
  const side: PrimitiveDrawerSide =
    sideProp === "start" ? "left" : sideProp === "end" ? "right" : sideProp;

  if (
    findDrawerPart(children as ReactNode, DrawerContent) ||
    findDrawerPart(children as ReactNode, DrawerTrigger)
  ) {
    return createElement(DrawerCompound, props);
  }

  const descriptionChildren = descriptionChannel(children);

  const handle = usePrimitive(drawerPrimitive, {
    ...(open === undefined ? {} : { open }),
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
    modal,
    dismissible,
    initialFocus,
    label,
    ...(id === undefined ? {} : { id }),
    description,
    side,
    size,
    swipeToDismiss,
    handleLabel,
    closeLabel,
    ...(dismissThreshold === undefined ? {} : { dismissThreshold }),
    ...(reducedMotion === undefined ? {} : { reducedMotion }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
  });

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, and a part the options exclude renders null.
  const backdropPart = usePart(handle as never, "backdrop", {}, undefined, {
    portal: true,
  });
  const content = usePart(handle as never, "content", {
    children: descriptionChildren === undefined ? (children as ReactNode) : null,
  });
  const panelContent = usePart(handle as never, "panel-content", {});
  const title = usePart(handle as never, "title", { children: label });
  const descriptionPart = usePart(handle as never, "description", { children: description });
  const grabber = usePart(handle as never, "handle", {});
  const close = usePart(handle as never, "close", { children: "\u00d7" });

  const panel = usePart<DrawerPartState>(
    handle as never,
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
        // Description children render after the chrome, as the view-based
        // component arranged them; React content already lives in the slot.
        descriptionChildren === undefined ? null : descriptionNodes(descriptionChildren),
        close,
      ),
    },
    render as never,
    { portal: true },
  );

  return createElement(Fragment, null, backdropPart, panel);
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

export { DrawerRoot } from "./drawer-parts";
export type { DrawerRootProps } from "./drawer-parts";
