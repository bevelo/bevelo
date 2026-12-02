// A compound popover for React: the host owns the trigger, the kit owns the panel.
//
// This is the same architecture as ./menu: the parts are markers, the root walks
// its children once, and the root mounts the real @bevelo/core component through
// the ordinary React adapter. What differs is where the trigger comes from. A
// menu trigger is a button the compound package renders; a popover trigger is the
// *host's* element, because the host needs its own styling, its own icon and its
// own click handler. So there are five decisions here worth naming:
//
// 1. PopoverTrigger clones the host's element instead of wrapping it. The root
//    needs the anchor element for the positioning engine, and React only gives a
//    ref to an element it renders itself, so the trigger uses cloneElement to add
//    one. That is the "cloneElement" branch of the contract: no wrapper element
//    is introduced, and the host's element stays the one the host wrote.
//
// 2. The trigger's control attributes and gestures are written onto the resolved
//    element, not passed as props. cloneElement can merge ARIA attributes into a
//    DOM element, but not into a kit component: a kit wrapper renders its own
//    container and consumes the props its schema declares, so aria-expanded,
//    aria-controls and a pointer handler handed to <PopoverTrigger><Button/></>
//    would be swallowed. The trigger therefore resolves the element from the ref
//    value (the element itself, for an intrinsic child or a kit component) and
//    writes the attributes and the click listener directly. That
//    keeps the observable contract ("the host's element carries aria-expanded /
//    aria-controls and toggles") true for both kinds of child, and it is why the
//    click listener is registered in the capture phase: it must run before the
//    host's own onClick, which is what "the host's handler runs after the toggle"
//    means. A listen bubble-phase listener would otherwise depend on the child's
//    own wiring order.
//
// 3. The panel's id is written onto the mounted panel element. @bevelo/core's
//    popover schema has no id prop (the panel is a portalled dialog with no name
//    of its own), so aria-controls would point at nothing. The root generates an
//    id and assigns it to the panel through the wrapper's ref in a layout
//    effect; the ref value is the portalled panel element. That is the one DOM
//    fact the schema cannot express.
//
// 4. The open boolean is the root's, and the surface is always driven with it
//    (never defaultOpen). The trigger's aria-expanded and the panel therefore
//    cannot disagree: both read the same value. defaultOpen is only the root's
//    initial state, and onOpenChange fires for the trigger's request and for the
//    panel's own closes (Escape, outside press).
//
// 5. Content is React content. The core popover renders a content slot and the
//    adapter portals React children into it, so PopoverContent's JSX is mounted
//    by React inside the panel: a kit <Button> keeps its own state and handlers
//    there. A Child[] tree (or plain text) is description-shaped, so the adapter
//    sends it down the description channel after the slot exactly as before; one
//    panel should use one of the two channels, not both.
//
// PopoverContent is a marker. Markers must be direct children of <Popover> or of
// a fragment/array directly under it; anything else among the children is
// ignored, as Menu does.
//
// 6. PopoverTrigger also accepts `render`, and it replaces the host's child
//    element rather than being rendered in addition to it. The trigger is the
//    one element this layer owns (the panel is core's portalled dialog), so it
//    is the only place a render function can apply. The function receives the
//    attributes the trigger would have written - aria-haspopup/aria-expanded/
//    aria-controls, data-state - plus the ref that registers the anchor, and it
//    must spread them (a trigger nobody can register is a panel with no anchor).
//    The click that toggles is still the capture-phase listener the child path
//    uses, not a second prop: one activation path, so a host that also writes
//    its own handler cannot double-toggle. The panel is core DOM, so
//    PopoverContent has no `render` and its type says so.
//
// @stable — follows semver.

import {
  Fragment,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { useSyncExternalStore } from "react";
import type { Placement, PopupPlacementProps } from "@bevelo/core";
import { Popover as PopoverSurface } from "./popover-surface";
import { reactAttributes } from "./describe";
import { renderElement } from "./primitive";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import {
  asHTMLElement,
  createOverlayController,
  isIconOnlyChild,
  joinClassNames,
  pickDOMAttrs,
  type OverlayController,
  type OverlayOpenOptions,
} from "./compound-helpers";

export type PopoverController<TPayload = unknown, TReturn = unknown> = OverlayController<
  TPayload,
  TReturn
>;

/** Creates an imperative controller for a compound `<Popover controller={...}>`. */
export const createPopoverController = createOverlayController;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The root's props. */
export interface PopoverProps<TPayload = unknown, TReturn = unknown> extends PopupPlacementProps {
  /** The trigger and the content marker; only the parts are read. */
  readonly children?: ReactNode;
  /** The host's value. A present value makes the open state controlled. */
  readonly open?: boolean | undefined;
  /** What is open when the host does not control it. */
  readonly defaultOpen?: boolean | undefined;
  /** Preferred side for the panel; flips when there is no room. */
  readonly placement?: Placement | undefined;
  /** Gap between the anchor and the panel, in pixels. */
  readonly offset?: number | undefined;
  /** Whether the rest of the page is inert while the panel is open. */
  readonly modal?: boolean | "trap-focus" | undefined;
  /** Whether outside pointer/escape interaction dismisses the popover. */
  readonly dismissible?: boolean | undefined;
  /** Fires when dismissal is blocked because `dismissible` is false. */
  readonly onDismissAttempt?: ((details: { readonly reason: string }) => void) | undefined;
  /** Fires after open/close transitions settle. */
  readonly onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  /** Open when hovering the trigger. */
  readonly openOnHover?: boolean | undefined;
  /** Delay before hover-opening in milliseconds. */
  readonly delay?: number | undefined;
  /** Delay before hover-closing in milliseconds. */
  readonly closeDelay?: number | undefined;
  /** Presentation hint accepted from cross-surface demos. */
  readonly presentation?: string | undefined;
  /** Distance kept between the arrow and the panel corners. */
  readonly arrowPadding?: number | undefined;
  /** Container to portal into. */
  readonly container?:
    | HTMLElement
    | DocumentFragment
    | null
    | (() => HTMLElement | DocumentFragment | null | undefined)
    | undefined;
  /** Imperative open/close/toggle controller. */
  readonly controller?: PopoverController<TPayload, TReturn> | undefined;
  /** Reported whenever the open value changes, whoever changed it. */
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
  /** Reported whenever an imperative trigger or open() changes the active payload. */
  readonly onPayloadChange?: ((payload: TPayload | undefined) => void) | undefined;
}

/** Props of the trigger: either one child element, `render`, or button props + children. */
export interface PopoverTriggerProps<TPayload = unknown>
  extends Omit<ComponentPropsWithoutRef<"button">, "type"> {
  readonly children?: ReactNode;
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  readonly shortcut?: string | undefined;
  readonly controller?: PopoverController<TPayload, any> | undefined;
  readonly payload?: TPayload | undefined;
}

/** Props of the panel content marker. */
export interface PopoverContentProps<TPayload = unknown> extends PopupPlacementProps {
  readonly children?: ReactNode | ((state: { payload: TPayload | undefined }) => ReactNode);
  /** Accessible name of the panel. */
  readonly label?: string | undefined;
  readonly anchor?: Element | null | (() => Element | null | undefined) | undefined;
  readonly keepMounted?: boolean | undefined;
  readonly initialFocus?: string | HTMLElement | Ref<HTMLElement> | undefined;
  readonly finalFocus?: string | HTMLElement | Ref<HTMLElement> | undefined;
  readonly inline?: boolean | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly placement?: Placement | undefined;
  readonly offset?: number | undefined;
  readonly arrowPadding?: number | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/** Props of a popover arrow element. */
export type PopoverArrowProps = ComponentPropsWithoutRef<"div">;
/** Props of a popover title element. */
export type PopoverTitleProps = ComponentPropsWithoutRef<"h2"> & {
  readonly render?:
    | RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>
    | ReactElement
    | undefined;
};
/** Props of a popover description element. */
export type PopoverDescriptionProps = ComponentPropsWithoutRef<"p">;
/** Props of a popover close button. */
export type PopoverCloseProps = Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly render?:
    | RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>
    | ReactElement
    | undefined;
};

// ---------------------------------------------------------------------------
// Reading helpers (the same shape as ./menu's)
// ---------------------------------------------------------------------------

/** The element with the given part type, through fragments and arrays. */
function findPart(
  node: ReactNode,
  type: unknown,
): ReactElement<Record<string, unknown>> | undefined {
  if (node === null || node === undefined || typeof node === "boolean") {
    return undefined;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findPart(child as ReactNode, type);
      if (hit) {
        return hit;
      }
    }
    return undefined;
  }
  if (!isValidElement(node)) {
    return undefined;
  }
  const element = node as ReactElement<Record<string, unknown>>;
  if (element.type === type) {
    return element;
  }
  if (element.type === Fragment) {
    return findPart(element.props["children"] as ReactNode, type);
  }
  return undefined;
}

/** A ref is either a callback or a mutable box. */
function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (ref === null || ref === undefined) {
    return;
  }
  if (typeof ref === "function") {
    ref(value);
    return;
  }
  (ref as { current: T | null }).current = value;
}

/**
 * The DOM element behind a ref value.
 *
 * An intrinsic child hands React the element itself, and a kit component's ref
 * hands over the node it rendered (for Button, the button itself). Both are
 * anchors the positioning engine can use.
 */
function resolveElement(value: unknown): HTMLElement | null {
  return value instanceof HTMLElement ? value : null;
}

/** The trigger's one child element, or a message naming the mistake. */
function singleElementChild(children: ReactNode): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(children)) {
    return children.length === 1 ? singleElementChild(children[0] as ReactNode) : undefined;
  }
  return isValidElement(children) && children.type !== Fragment
    ? (children as ReactElement<Record<string, unknown>>)
    : undefined;
}

// ---------------------------------------------------------------------------
// The root's context: the one open value plus the registered anchor.
// ---------------------------------------------------------------------------

interface PopoverRoot {
  readonly open: boolean;
  readonly panelId: string;
  /** The element the panel is positioned against, once the trigger mounted. */
  readonly anchor: HTMLElement | null;
  readonly toggle: () => void;
  readonly close: () => void;
  readonly registerAnchor: (element: HTMLElement | null) => void;
  readonly registerArrow: (element: HTMLElement | null) => void;
}

const PopoverContext = createContext<PopoverRoot | null>(null);
const PopoverShortcutContext = createContext<string>("");

// ---------------------------------------------------------------------------
// The parts
// ---------------------------------------------------------------------------

/** The state a trigger's render function reads; a trigger has no machine. */
function triggerState(open: boolean): PrimitiveState {
  return {
    state: open ? "open" : "closed",
    disabled: false,
    pending: false,
    busy: false,
    open,
    pressed: false,
    checked: false,
    selected: false,
    expanded: open,
    value: undefined,
  };
}

/**
 * The trigger: the host's element, cloned, with the popover's control state.
 *
 * It renders no wrapper and no second button. The ref it adds is how the root
 * learns the anchor; the attributes and the click listener are written onto the
 * resolved element because a kit component would consume (and drop) them as
 * props. The host's own onClick is untouched and runs after the toggle.
 *
 * With `render` the element is the host's render function's instead of a cloned
 * child, and the same ref, attributes and listener still land on it - so the two
 * paths differ only in who writes the tag. The render function also receives the
 * attributes as props (translated by reactAttributes, like the generated
 * wrappers' render path), which is what makes the state visible in a single
 * pass rather than only after the layout effect writes it.
 */
const EMPTY_OVERLAY_STATE = { open: false, payload: undefined, anchor: null } as const;

export function PopoverTrigger<TPayload = unknown>(
  props: PopoverTriggerProps<TPayload>,
): ReactElement {
  const root = useContext(PopoverContext);
  const {
    render,
    shortcut,
    children,
    controller,
    payload,
    className,
    style,
    onClick: hostOnClick,
    ...rest
  } = props;
  if (root === null && controller === undefined) {
    throw new Error("<PopoverTrigger> must be rendered inside <Popover> or passed a controller.");
  }
  if (render !== undefined && children !== undefined) {
    throw new Error(
      "<PopoverTrigger> takes either one child element or render, not both: both would be the anchor.",
    );
  }
  const child = render === undefined ? singleElementChild(children) : undefined;
  const cloneTarget = child && !isIconOnlyChild(child) ? child : undefined;
  const hostRef = useRef<Ref<unknown> | undefined>(undefined);
  hostRef.current =
    cloneTarget === undefined ? undefined : (cloneTarget.props as { ref?: Ref<unknown> }).ref;

  const [element, setElement] = useState<HTMLElement | null>(null);
  const ctrlState = useSyncExternalStore(
    (cb) => (controller ? controller._subscribe(cb) : () => {}),
    () => (controller ? controller._getState() : EMPTY_OVERLAY_STATE),
    () => EMPTY_OVERLAY_STATE,
  );

  const isTriggerOpen = controller
    ? Boolean(ctrlState.open && (ctrlState.anchor === null || ctrlState.anchor === element))
    : Boolean(root?.open);
  const panelId = root?.panelId;

  const latest = useRef({ root, controller, payload, element });
  latest.current = { root, controller, payload, element };

  const setRef = useCallback((value: unknown) => {
    const resolved = resolveElement(value);
    setElement((prev) => (prev === resolved ? prev : resolved));
    if (!latest.current.controller) {
      latest.current.root?.registerAnchor(resolved);
    }
    assignRef(hostRef.current, value);
  }, []);

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    element.setAttribute("aria-haspopup", "dialog");
    element.setAttribute("aria-expanded", isTriggerOpen ? "true" : "false");
    if (panelId) {
      element.setAttribute("aria-controls", panelId);
    }
    element.setAttribute("data-state", isTriggerOpen ? "open" : "closed");
    if (isTriggerOpen) {
      element.setAttribute("data-open", "");
    } else {
      element.removeAttribute("data-open");
    }
    return () => {
      element.removeAttribute("data-open");
      element.removeAttribute("data-state");
      element.removeAttribute("aria-expanded");
      element.removeAttribute("aria-controls");
      element.removeAttribute("aria-haspopup");
    };
  }, [element, isTriggerOpen, panelId]);

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const onClick = (): void => {
      const cur = latest.current;
      if (cur.controller) {
        const opts: OverlayOpenOptions<TPayload> = { anchor: element };
        cur.controller.toggle(
          "payload" in props ? { ...opts, payload: cur.payload as TPayload } : opts,
        );
      } else {
        cur.root?.toggle();
      }
    };
    element.addEventListener("click", onClick, true);
    return () => element.removeEventListener("click", onClick, true);
  }, [element]);

  if (render !== undefined) {
    const part: PartElementProps<PrimitiveState> = {
      ...reactAttributes("button", {
        "aria-haspopup": "dialog",
        "aria-expanded": isTriggerOpen ? "true" : "false",
        ...(panelId ? { "aria-controls": panelId } : {}),
        ...(isTriggerOpen ? { "data-open": "" } : {}),
        "data-state": isTriggerOpen ? "open" : "closed",
      }),
      ref: setRef,
    };
    const rendered = renderElement(
      "button",
      part as never,
      render as never,
      triggerState(isTriggerOpen),
    ) as ReactElement;
    if (shortcut !== undefined) {
      return (
        <PopoverShortcutContext.Provider value={shortcut}>
          {rendered}
        </PopoverShortcutContext.Provider>
      );
    }
    return rendered;
  }
  if (cloneTarget) {
    return cloneElement(cloneTarget, {
      ...rest,
      ...(className
        ? { className: joinClassNames(className, cloneTarget.props["className"] as string | undefined) }
        : {}),
      ...(style
        ? { style: { ...(cloneTarget.props["style"] as CSSProperties | undefined), ...style } }
        : {}),
      ref: setRef,
    });
  }
  return (
    <button {...rest} type="button" className={className} style={style} ref={setRef} onClick={hostOnClick}>
      {children}
    </button>
  );
}
PopoverTrigger.displayName = "PopoverTrigger";

/** The panel content marker. Renders nothing; the root reads through it. */
export function PopoverContent<TPayload = unknown>(
  _props: PopoverContentProps<TPayload>,
): ReactNode {
  return null;
}
PopoverContent.displayName = "PopoverContent";

export function PopoverArrow(props: PopoverArrowProps): ReactElement {
  const root = useContext(PopoverContext);
  const { className, style, ...rest } = props;
  return (
    <div
      data-slot="arrow"
      className={className}
      style={style}
      {...rest}
      ref={(el) => root?.registerArrow(el)}
    />
  );
}
PopoverArrow.displayName = "PopoverArrow";

export function PopoverTitle({ children, render, ...props }: PopoverTitleProps): ReactElement {
  return renderElement(
    "h2",
    {
      ...props,
      "data-part": "title",
      ...(children !== undefined ? { children } : {}),
    } as never,
    render as never,
  ) as ReactElement;
}
PopoverTitle.displayName = "PopoverTitle";

export function PopoverDescription({ children, ...props }: PopoverDescriptionProps): ReactElement {
  return (
    <p data-part="description" {...props}>
      {children}
    </p>
  );
}
PopoverDescription.displayName = "PopoverDescription";

/** Inline keyboard shortcut hint rendered inside a popover trigger. */
export function PopoverShortcut(
  props: Omit<ComponentPropsWithoutRef<"kbd">, "children"> & {
    readonly children?:
      | ReactNode
      | ((shortcut: { readonly text: string; readonly raw: string }) => ReactNode);
  },
): ReactElement {
  const { children, ...rest } = props;
  const ctxShortcut = useContext(PopoverShortcutContext);
  const content =
    typeof children === "function"
      ? children({ text: ctxShortcut, raw: ctxShortcut })
      : (children ?? ctxShortcut);
  return (
    <kbd aria-hidden="true" data-slot="popover-shortcut" {...rest}>
      {content}
    </kbd>
  );
}
PopoverShortcut.displayName = "PopoverShortcut";

export function PopoverClose({ children, render, onClick, ...props }: PopoverCloseProps): ReactElement {
  const root = useContext(PopoverContext);
  return renderElement(
    "button",
    {
      ...props,
      ...(render === undefined ? { type: "button" } : {}),
      "data-part": "close",
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        root?.close();
        onClick?.(e);
      },
      children: children ?? "Close",
    } as never,
    render as never,
  ) as ReactElement;
}
PopoverClose.displayName = "PopoverClose";

// ---------------------------------------------------------------------------
// The root
// ---------------------------------------------------------------------------

export function Popover<TPayload = unknown, TReturn = unknown>(
  props: PopoverProps<TPayload, TReturn>,
): ReactElement {
  const {
    children,
    open: controlledOpen,
    defaultOpen = false,
    placement = "bottom",
    offset = 8,
    side,
    align,
    sideOffset,
    alignOffset,
    arrowPadding,
    container,
    modal = false,
    dismissible: _dismissible,
    onDismissAttempt: _onDismissAttempt,
    onOpenChangeComplete: _onOpenChangeComplete,
    openOnHover: _openOnHover,
    delay: _delay,
    closeDelay: _closeDelay,
    presentation: _presentation,
    controller,
    onOpenChange,
    onPayloadChange,
  } = props;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [ctrlAnchor, setCtrlAnchor] = useState<HTMLElement | null>(() =>
    asHTMLElement(controller?._getState().anchor),
  );
  const [payload, setPayload] = useState<TPayload | undefined>(() => controller?._getState().payload);
  const arrowRef = useRef<HTMLElement | null>(null);
  const panelId = "ui-popover-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const surface = useRef<HTMLElement | null>(null);

  const effectiveAnchor = ctrlAnchor ?? anchor;

  const updatePayload = (nextPayload: TPayload | undefined): void => {
    setPayload(nextPayload);
    onPayloadChange?.(nextPayload);
  };

  const request = (next: boolean, reason = "dismiss", returnValue?: TReturn): void => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
    controller?._setState({ open: next, payload, anchor: effectiveAnchor });
    if (!next) {
      controller?._resolve(reason, returnValue);
    }
  };
  const registerAnchor = useCallback((element: HTMLElement | null) => {
    setAnchor((previous) => (previous === element ? previous : element));
  }, []);
  const registerArrow = useCallback((element: HTMLElement | null) => {
    arrowRef.current = element;
  }, []);

  const latestRef = useRef({ open, payload, effectiveAnchor, request, updatePayload });
  latestRef.current = { open, payload, effectiveAnchor, request, updatePayload };
  useEffect(() => {
    if (!controller) return;
    return controller._attach({
      open: (options) => {
        const optionAnchor = asHTMLElement(options?.anchor);
        if (optionAnchor) {
          setCtrlAnchor(optionAnchor);
        }
        if (options && "payload" in options) {
          latestRef.current.updatePayload(options.payload);
        }
        const nextAnchor = optionAnchor ?? latestRef.current.effectiveAnchor;
        const nextPayload =
          options && "payload" in options ? options.payload : latestRef.current.payload;
        controller._setState({ open: true, payload: nextPayload, anchor: nextAnchor });
        latestRef.current.request(true, "imperative");
      },
      close: (returnValue, reason = "imperative") => {
        latestRef.current.request(false, reason, returnValue);
      },
      toggle: (options) => {
        const optionAnchor = asHTMLElement(options?.anchor);
        const nextAnchor = optionAnchor ?? latestRef.current.effectiveAnchor;
        const switchingAnchor =
          latestRef.current.open &&
          optionAnchor !== null &&
          optionAnchor !== latestRef.current.effectiveAnchor;
        if (switchingAnchor) {
          setCtrlAnchor(optionAnchor);
          const nextPayload =
            options && "payload" in options ? options.payload : latestRef.current.payload;
          if (options && "payload" in options) {
            latestRef.current.updatePayload(options.payload);
          }
          controller._setState({ open: true, payload: nextPayload, anchor: nextAnchor });
          return;
        }
        if (optionAnchor) {
          setCtrlAnchor(optionAnchor);
        }
        if (options && "payload" in options) {
          latestRef.current.updatePayload(options.payload);
        }
        const willOpen = !latestRef.current.open;
        const nextPayload =
          options && "payload" in options ? options.payload : latestRef.current.payload;
        controller._setState({ open: willOpen, payload: nextPayload, anchor: nextAnchor });
        latestRef.current.request(willOpen, "imperative");
      },
    });
  }, [controller]);

  useEffect(() => {
    const el = surface.current;
    if (!el || !open) return;
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || form.getAttribute("method") !== "dialog") {
        return;
      }
      event.preventDefault();
      const submitter = event.submitter as HTMLButtonElement | null;
      latestRef.current.request(
        false,
        submitter?.value === "cancel" ? "close-press" : "submit",
        submitter?.value as TReturn | undefined,
      );
    };
    el.addEventListener("submit", onSubmit);
    return () => el.removeEventListener("submit", onSubmit);
  }, [open]);

  useLayoutEffect(() => {
    const element = surface.current;
    if (element) {
      element.id = panelId;
    }
  });

  const setSurfaceRef = useCallback((element: HTMLElement | null) => {
    surface.current = element;
  }, []);

  const content = findPart(children, PopoverContent);
  const contentProps = content?.props;
  const label = typeof contentProps?.["label"] === "string" ? contentProps["label"] : "";
  const rawChildren = contentProps?.["children"] as
    | ReactNode
    | ((state: { payload: TPayload | undefined }) => ReactNode)
    | undefined;
  const contentChildren =
    (typeof rawChildren === "function" ? rawChildren({ payload }) : rawChildren) ?? [];
  const contentClass = typeof contentProps?.["className"] === "string" ? contentProps["className"] : undefined;
  const contentStyle =
    contentProps?.["style"] && typeof contentProps["style"] === "object"
      ? (contentProps["style"] as CSSProperties)
      : undefined;
  const contentAttrs = pickDOMAttrs(contentProps);
  const resolvedPlacement = (contentProps?.["placement"] as Placement | undefined) ?? placement;
  const resolvedOffset = (contentProps?.["offset"] as number | undefined) ?? offset;
  const resolvedSide = (contentProps?.["side"] as PopoverProps["side"]) ?? side;
  const resolvedAlign = (contentProps?.["align"] as PopoverProps["align"]) ?? align;
  const resolvedSideOffset = (contentProps?.["sideOffset"] as number | undefined) ?? sideOffset;
  const resolvedAlignOffset = (contentProps?.["alignOffset"] as number | undefined) ?? alignOffset;
  const resolvedArrowPadding = (contentProps?.["arrowPadding"] as number | undefined) ?? arrowPadding;
  const customAnchor = contentProps?.["anchor"] as
    | Element
    | null
    | (() => Element | null | undefined)
    | undefined;
  const resolvedContainer = typeof container === "function" ? container() : container;

  return (
    <PopoverContext.Provider
      value={{
        open,
        panelId,
        anchor: effectiveAnchor,
        toggle: () => request(!open, "imperative"),
        close: () => request(false, "close-press"),
        registerAnchor,
        registerArrow,
      }}
    >
      {children}
      <PopoverSurface
        ref={setSurfaceRef}
        anchor={() => {
          const explicit =
            typeof customAnchor === "function" ? customAnchor() : customAnchor;
          return explicit ?? effectiveAnchor ?? undefined;
        }}
        arrow={() => arrowRef.current ?? undefined}
        open={open}
        modal={modal === true || modal === "trap-focus"}
        placement={resolvedPlacement}
        offset={resolvedOffset}
        {...(resolvedSide !== undefined ? { side: resolvedSide } : {})}
        {...(resolvedAlign !== undefined ? { align: resolvedAlign } : {})}
        {...(resolvedSideOffset !== undefined ? { sideOffset: resolvedSideOffset } : {})}
        {...(resolvedAlignOffset !== undefined ? { alignOffset: resolvedAlignOffset } : {})}
        {...(resolvedArrowPadding !== undefined ? { arrowPadding: resolvedArrowPadding } : {})}
        {...(resolvedContainer !== undefined && resolvedContainer !== null
          ? { container: resolvedContainer }
          : {})}
        className={contentClass}
        style={contentStyle}
        {...contentAttrs}
        label={label}
        onOpenChange={(next) => request(next)}
        children={contentChildren}
      />
    </PopoverContext.Provider>
  );
}
Popover.displayName = "Popover";