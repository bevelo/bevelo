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
  panelLabelAttrs,
  pickDOMAttrs,
  useCompoundPart,
  useCompoundShape,
  usePanelLabel,
  usePanelLabelling,
  useRegisteredSurface,
  useSurfaceRegistration,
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
  readonly toggle: () => void;
  readonly close: (returnValue?: string) => void;
  readonly titleId: string;
  readonly descriptionId: string;
}
const DrawerCompoundContext = createContext<DrawerCompoundScope | null>(null);

function useDrawerScope(part: string): DrawerCompoundScope {
  const ctx = useContext(DrawerCompoundContext);
  if (ctx === null) {
    throw new Error(`<${part}> must be rendered inside <Drawer>.`);
  }
  return ctx;
}

function sideOf(side: DrawerSide): PrimitiveDrawerSide {
  return side === "start" ? "left" : side === "end" ? "right" : side;
}

function focusOf(initialFocus: DrawerProps["initialFocus"]): "first" | "panel" | "none" {
  return initialFocus === "panel" || initialFocus === "none" ? initialFocus : "first";
}

export function DrawerTrigger({
  children,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactElement {
  const ctx = useDrawerScope("DrawerTrigger");
  useCompoundPart(ctx.registerPart);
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
    | ((state: { readonly open: boolean; readonly interactive: boolean }) => ReactNode);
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
    side: sideOf(side ?? ctx.side),
    size: size ?? ctx.size,
    swipeToDismiss: ctx.swipeToDismiss,
    handleLabel: ctx.handleLabel,
    closeLabel: ctx.closeLabel,
    ...(ctx.dismissThreshold === undefined ? {} : { dismissThreshold: ctx.dismissThreshold }),
    ...(ctx.reducedMotion === undefined ? {} : { reducedMotion: ctx.reducedMotion }),
    onOpenChange: (next, reason) => ctx.setOpen(next, reason),
  });

  const backdrop = usePart(
    handle as never,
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
    handle as never,
    "root",
    {
      ...pickDOMAttrs(rest),
      ...panelLabelAttrs(ids),
      ...(className === undefined ? {} : { className }),
      ...(style === undefined ? {} : { style }),
      children:
        typeof children === "function"
          ? children({ open: ctx.open, interactive: !ctx.modal })
          : (children ?? null),
    },
    undefined,
    { portal: true },
  );
  return createElement(Fragment, null, backdrop, panel);
}
DrawerContent.displayName = "DrawerContent";

export function DrawerTitle({ children, ...rest }: ComponentPropsWithoutRef<"h2">): ReactElement {
  const ctx = useContext(DrawerCompoundContext);
  const id = rest.id ?? ctx?.titleId;
  usePanelLabel(ctx?.labelling, "title", id);
  return (
    <h2 {...rest} id={id} data-part="title">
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

export function DrawerHandle(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const ctx = useContext(DrawerCompoundContext);
  if (ctx === null) {
    return DrawerParts.DrawerHandlePart(props as never);
  }
  return createElement("div", { "data-part": "handle", ...props });
}

export function DrawerOutlet({ children, ...rest }: ComponentPropsWithoutRef<"div">): ReactElement {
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
    return DrawerParts.DrawerClosePart({ children, onClick, ...rest } as never);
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

/** The whole drawer, without parts: the panel's chrome from props, `children` as its content. */
function DrawerWhole(
  props: Omit<DrawerProps, "open" | "defaultOpen" | "controller" | "onOpenChange"> & {
    readonly open: boolean;
    readonly onOpenChange: (open: boolean, reason: PrimitiveDrawerDismissReason) => void;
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
    side = "right",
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
    ...element
  } = props;

  const descriptionChildren = descriptionChannel(children);

  const handle = usePrimitive(drawerPrimitive, {
    open,
    modal,
    dismissible,
    initialFocus: focusOf(initialFocus),
    label,
    ...(id === undefined ? {} : { id }),
    description,
    side: sideOf(side),
    size,
    swipeToDismiss,
    handleLabel,
    closeLabel,
    ...(dismissThreshold === undefined ? {} : { dismissThreshold }),
    ...(reducedMotion === undefined ? {} : { reducedMotion }),
    onOpenChange,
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
  const close = usePart(handle as never, "close", { children: "×" });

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
        // Description children render after the chrome; React content already
        // lives in the slot.
        descriptionChildren === undefined ? null : descriptionNodes(descriptionChildren),
        close,
      ),
    },
    render as never,
    { portal: true },
  );

  return createElement(Fragment, null, backdropPart, panel);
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
  const { open: controlledOpen, defaultOpen = false, controller, onOpenChange, ...whole } = props;
  const {
    modal = true,
    dismissible = true,
    initialFocus,
    label,
    side = "right",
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
  const titleId = "ui-drawer-title-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const descriptionId = "ui-drawer-desc-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const labelling = usePanelLabelling();
  const [backdrop, setBackdrop] = useRegisteredSurface();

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
      if (controller) {
        // Resolve any pending promise opened through createDrawerController.
        queueMicrotask(() => controller.close(returnValue));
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
        toggle: () => setOpen(!open),
        close: closeWithResult,
        titleId,
        descriptionId,
      },
    },
    shape.compound
      ? (children as ReactNode)
      : createElement(DrawerWhole, { ...whole, open, onOpenChange: setOpen }),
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

