// A compound popover for React: the host owns the trigger, the kit owns the panel.
//
// The root owns the open value and publishes it through context; PopoverContent
// mounts @bevelo/core's popover through the ordinary React adapter. Every part
// reads the root's context, so a part works at any depth below <Popover>,
// including inside the host's own components. Five decisions are worth naming:
//
// 1. PopoverTrigger clones the host's element instead of wrapping it. The root
//    needs the anchor element for the positioning engine, and React only gives a
//    ref to an element it renders itself, so the trigger uses cloneElement to add
//    one. No wrapper element is introduced, and the host's element stays the one
//    the host wrote.
//
// 2. The trigger's control attributes and gestures are written onto the resolved
//    element, not passed as props. cloneElement can merge ARIA attributes into a
//    DOM element, but not into a kit component: a kit wrapper renders its own
//    container and consumes the props its schema declares, so aria-expanded,
//    aria-controls and a pointer handler handed to <PopoverTrigger><Button/></>
//    would be swallowed. The trigger therefore resolves the element from the ref
//    value and writes the attributes and the click listener directly. The click
//    listener is registered in the capture phase so it runs before the host's
//    own onClick.
//
// 3. The panel's id is written onto the mounted panel element. @bevelo/core's
//    popover schema has no id prop, so aria-controls would point at nothing. The
//    root generates an id and PopoverContent assigns it to the panel through the
//    surface's ref in a layout effect.
//
// 4. The open boolean is the root's, and the surface is always driven with it
//    (never defaultOpen). The trigger's aria-expanded and the panel therefore
//    cannot disagree. defaultOpen is only the root's initial state, and
//    onOpenChange fires for the trigger's request and for the panel's own closes
//    (Escape, outside press).
//
// 5. Content is React content. The core popover renders a content slot and the
//    adapter portals React children into it, so a kit <Button> keeps its own
//    state and handlers there.
//
// PopoverTrigger also accepts `render`, which replaces the host's child element.
// The function receives the attributes the trigger would have written plus the
// ref that registers the anchor, and must spread them. The click that toggles is
// still the capture-phase listener, so a host that also writes its own handler
// cannot double-toggle. The panel is core DOM, so PopoverContent has no `render`.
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
import { createDetails } from "@bevelo/core";
import type { ChangeDetails, Placement, PopupPlacementProps } from "@bevelo/core";
import { Popover as PopoverSurface } from "./popover-surface";
import { reactAttributes } from "./describe";
import { renderElement } from "./primitive";
import { registerShortcut, useShortcutHint } from "./shortcuts";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import {
  asHTMLElement,
  createOverlayController,
  isIconOnlyChild,
  joinClassNames,
  pickDOMAttrs,
  panelLabelAttrs,
  pickPlacement,
  usePanelLabel,
  usePanelLabelling,
  type OverlayController,
  type PanelLabelling,
  type OverlayOpenOptions,
  type OverlayPressDetails,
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

/** Change details reported alongside Popover `onOpenChange`. */
export type PopoverChangeDetails<TReturn = unknown> = ChangeDetails<string> & {
  readonly returnValue?: TReturn | undefined;
};

/** The root's props. */
export interface PopoverProps<TPayload = unknown, TReturn = unknown> extends PopupPlacementProps {
  /** The trigger, the content and any other parts. */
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
  /**
   * Reported whenever the open value changes, whoever changed it, with why:
   * `"trigger-press"`, `"shortcut"`, `"close-press"`, `"submit"`, `"dismiss"`
   * or `"imperative"`. `details.cancel()` keeps the current value.
   */
  readonly onOpenChange?: ((open: boolean, details: PopoverChangeDetails<TReturn>) => void) | undefined;
  /** Reported whenever an imperative trigger or open() changes the active payload. */
  readonly onPayloadChange?: ((payload: TPayload | undefined) => void) | undefined;
}

/** Props of the trigger: either one child element, `render`, or button props + children. */
export interface PopoverTriggerProps<TPayload = unknown>
  extends Omit<ComponentPropsWithoutRef<"button">, "type" | "className"> {
  readonly children?: ReactNode;
  /** A class name, or one computed from the trigger's open state. */
  readonly className?: string | ((state: PrimitiveState) => string | undefined) | undefined;
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** Keys that toggle the popover from anywhere on the page, like `"mod+i"`. */
  readonly shortcut?: string | undefined;
  readonly controller?: PopoverController<TPayload, any> | undefined;
  readonly payload?: TPayload | undefined;
}

/** Props of the panel. Placement props set here win over the root's. */
export interface PopoverContentProps<TPayload = unknown> extends PopupPlacementProps {
  readonly children?: ReactNode | ((state: { payload: TPayload | undefined }) => ReactNode);
  /** Accessible name of the panel. */
  readonly label?: string | undefined;
  readonly anchor?: Element | null | (() => Element | null | undefined) | undefined;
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
// The root's context: the one open value, the anchor and the panel's options.
// ---------------------------------------------------------------------------

interface PopoverRoot {
  readonly open: boolean;
  readonly panelId: string;
  /** The element the panel is positioned against, once the trigger mounted. */
  readonly anchor: HTMLElement | null;
  readonly payload: unknown;
  readonly modal: boolean;
  /** The root's placement props; the content's own win over these. */
  readonly placement: Record<string, unknown>;
  readonly container: HTMLElement | DocumentFragment | null | undefined;
  readonly arrow: () => HTMLElement | undefined;
  /** Opens or closes from a trigger's press or shortcut. */
  readonly press: (details: OverlayPressDetails) => void;
  readonly close: (event?: Event) => void;
  readonly request: (next: boolean, details: PopoverChangeDetails) => void;
  readonly registerAnchor: (element: HTMLElement | null) => void;
  readonly registerArrow: (element: HTMLElement | null) => void;
  /** The title and description the panel renders, which name and describe it. */
  readonly labelling: PanelLabelling;
  readonly titleId: string;
  readonly descriptionId: string;
}

const PopoverContext = createContext<PopoverRoot | null>(null);
const PopoverShortcutContext = createContext<string>("");

function usePopoverRoot(part: string): PopoverRoot {
  const root = useContext(PopoverContext);
  if (root === null) {
    throw new Error(`<${part}> must be rendered inside <Popover>.`);
  }
  return root;
}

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
 * attributes as props (translated by reactAttributes, like every wrapper's
 * render path), which is what makes the state visible in a single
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
    ref: ownRef,
    ...rest
  } = props as PopoverTriggerProps<TPayload> & { readonly ref?: Ref<unknown> };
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
  // Both the cloned child's ref and a ref handed to the trigger itself (as a
  // `render={<PopoverTrigger/>}` host does) receive the element.
  const hostRef = useRef<{ child: Ref<unknown> | undefined; own: Ref<unknown> | undefined }>({
    child: undefined,
    own: undefined,
  });
  hostRef.current = {
    child: cloneTarget === undefined ? undefined : (cloneTarget.props as { ref?: Ref<unknown> }).ref,
    own: ownRef,
  };

  const [element, setElement] = useState<HTMLElement | null>(null);
  const generatedId = "ui-popover-trigger-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const ctrlState = useSyncExternalStore(
    (cb) => (controller ? controller._subscribe(cb) : () => {}),
    () => (controller ? controller._getState() : EMPTY_OVERLAY_STATE),
    () => EMPTY_OVERLAY_STATE,
  );

  const isTriggerOpen = controller
    ? Boolean(ctrlState.open && (ctrlState.anchor === null || ctrlState.anchor === element))
    : Boolean(root?.open);
  const panelId = root?.panelId;
  const resolvedClassName =
    typeof className === "function" ? className(triggerState(isTriggerOpen)) : className;

  const latest = useRef({ root, controller, payload, hasPayload: "payload" in props });
  latest.current = { root, controller, payload, hasPayload: "payload" in props };
  const elementRef = useRef<HTMLElement | null>(null);

  const setRef = useCallback((value: unknown) => {
    const resolved = resolveElement(value);
    elementRef.current = resolved;
    setElement((prev) => (prev === resolved ? prev : resolved));
    if (!latest.current.controller) {
      latest.current.root?.registerAnchor(resolved);
    }
    assignRef(hostRef.current.child, value);
    assignRef(hostRef.current.own, value);
  }, []);

  useLayoutEffect(() => {
    if (!element || element.id !== "") {
      return;
    }
    element.id = generatedId;
    return () => {
      if (element.id === generatedId) element.removeAttribute("id");
    };
  }, [element, generatedId]);

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    element.setAttribute("aria-haspopup", "dialog");
    element.setAttribute("aria-expanded", isTriggerOpen ? "true" : "false");
    if (panelId && isTriggerOpen) {
      element.setAttribute("aria-controls", panelId);
    } else {
      element.removeAttribute("aria-controls");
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

  // A press or the shortcut: opens the popover, or closes one that is open.
  const press = useCallback((reason: "trigger-press" | "shortcut", event: Event): void => {
    const cur = latest.current;
    if (cur.controller) {
      const opts: OverlayOpenOptions<TPayload> = { anchor: elementRef.current };
      cur.controller._press(cur.hasPayload ? { ...opts, payload: cur.payload as TPayload } : opts, {
        reason,
        event,
      });
    } else {
      cur.root?.press({ reason, event });
    }
  }, []);

  // Closed, the shortcut lives in the trigger's layer and pauses under any
  // layer above it. Open, its own popover is that layer, so it belongs to the
  // page and still closes what it opened.
  useEffect(() => {
    if (!shortcut || (!isTriggerOpen && !element)) {
      return;
    }
    return registerShortcut(shortcut, (event) => press("shortcut", event), {
      ...(isTriggerOpen || !element ? {} : { element }),
    });
  }, [shortcut, isTriggerOpen, element, press]);
  const hint = useShortcutHint(shortcut);
  const keyshortcuts = hint.ariaKeyshortcuts === "" ? undefined : hint.ariaKeyshortcuts;

  useLayoutEffect(() => {
    if (!element || keyshortcuts === undefined) {
      return;
    }
    element.setAttribute("aria-keyshortcuts", keyshortcuts);
    return () => element.removeAttribute("aria-keyshortcuts");
  }, [element, keyshortcuts]);

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const onClick = (event: MouseEvent): void => press("trigger-press", event);
    element.addEventListener("click", onClick, true);
    return () => element.removeEventListener("click", onClick, true);
  }, [element, press]);

  const withShortcut = (node: ReactElement): ReactElement =>
    shortcut === undefined ? (
      node
    ) : (
      <PopoverShortcutContext.Provider value={shortcut}>{node}</PopoverShortcutContext.Provider>
    );

  if (render !== undefined) {
    const part: PartElementProps<PrimitiveState> = {
      ...(rest as Record<string, unknown>),
      ...(hostOnClick === undefined ? {} : { onClick: hostOnClick }),
      ...reactAttributes("button", {
        "aria-haspopup": "dialog",
        "aria-expanded": isTriggerOpen ? "true" : "false",
        ...(panelId && isTriggerOpen ? { "aria-controls": panelId } : {}),
        ...(keyshortcuts === undefined ? {} : { "aria-keyshortcuts": keyshortcuts }),
        ...(isTriggerOpen ? { "data-open": "" } : {}),
        "data-state": isTriggerOpen ? "open" : "closed",
      }),
      ...(resolvedClassName === undefined ? {} : { className: resolvedClassName }),
      ...(style === undefined ? {} : { style }),
      ref: setRef,
    };
    return withShortcut(
      renderElement("button", part as never, render as never, triggerState(isTriggerOpen)) as ReactElement,
    );
  }
  if (cloneTarget) {
    return withShortcut(cloneElement(cloneTarget, {
      ...rest,
      ...(resolvedClassName
        ? { className: joinClassNames(resolvedClassName, cloneTarget.props["className"] as string | undefined) }
        : {}),
      ...(style
        ? { style: { ...(cloneTarget.props["style"] as CSSProperties | undefined), ...style } }
        : {}),
      ref: setRef,
    }));
  }
  return withShortcut(
    <button {...rest} type="button" className={resolvedClassName} style={style} ref={setRef} onClick={hostOnClick}>
      {children}
    </button>,
  );
}
PopoverTrigger.displayName = "PopoverTrigger";

/** The panel: mounts the core popover against the root's anchor, with the host's content. */
export function PopoverContent<TPayload = unknown>(props: PopoverContentProps<TPayload>): ReactNode {
  const root = usePopoverRoot("PopoverContent");
  const { children, label, anchor: customAnchor, className, style, ...rest } = props;
  const surface = useRef<HTMLElement | null>(null);
  const latest = useRef(root);
  latest.current = root;
  const { open, panelId } = root;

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
      latest.current.request(false, {
        ...createDetails({ reason: submitter?.value === "cancel" ? "close-press" : "submit", event }),
        returnValue: submitter?.value,
      });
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

  const content =
    (typeof children === "function"
      ? children({ payload: root.payload as TPayload | undefined })
      : children) ?? [];
  const placement = pickPlacement(root.placement, rest);
  const container = root.container;
  const ids = root.labelling.ids;
  // A label wins; then the title; with neither, the trigger's own name.
  const naming =
    label !== undefined && label !== ""
      ? {}
      : ids.title === null && root.anchor !== null && root.anchor.id !== ""
        ? { "aria-labelledby": root.anchor.id }
        : {};

  return (
    <PopoverSurface
      ref={setSurfaceRef}
      anchor={() => {
        const explicit = typeof customAnchor === "function" ? customAnchor() : customAnchor;
        return explicit ?? latest.current.anchor ?? undefined;
      }}
      arrow={root.arrow}
      open={open}
      modal={root.modal}
      {...placement}
      {...(container !== undefined && container !== null ? { container } : {})}
      className={className}
      style={style}
      {...pickDOMAttrs(rest)}
      {...panelLabelAttrs(label !== undefined && label !== "" ? { ...ids, title: null } : ids)}
      {...naming}
      label={label ?? ""}
      onOpenChange={(next) => latest.current.request(next, createDetails({ reason: "dismiss" }))}
      children={content}
    />
  );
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
  const root = useContext(PopoverContext);
  const id = props.id ?? root?.titleId;
  usePanelLabel(root?.labelling, "title", id);
  return renderElement(
    "h2",
    {
      ...props,
      id,
      "data-part": "title",
      ...(children !== undefined ? { children } : {}),
    } as never,
    render as never,
  ) as ReactElement;
}
PopoverTitle.displayName = "PopoverTitle";

export function PopoverDescription({ children, ...props }: PopoverDescriptionProps): ReactElement {
  const root = useContext(PopoverContext);
  const id = props.id ?? root?.descriptionId;
  usePanelLabel(root?.labelling, "description", id);
  return (
    <p data-part="description" {...props} id={id}>
      {children}
    </p>
  );
}
PopoverDescription.displayName = "PopoverDescription";

/**
 * A shortcut's keys formatted for the platform, like `⌘I`: the trigger's it sits
 * in, or its own `shortcut`. Hidden from screen readers, which hear the
 * trigger's `aria-keyshortcuts`.
 */
export function PopoverShortcut(
  props: Omit<ComponentPropsWithoutRef<"kbd">, "children"> & {
    /** Keys to show instead of the enclosing trigger's. */
    readonly shortcut?: string | undefined;
    readonly children?:
      | ReactNode
      | ((shortcut: { readonly text: string; readonly raw: string }) => ReactNode);
  },
): ReactElement {
  const { children, shortcut, ...rest } = props;
  const inherited = useContext(PopoverShortcutContext);
  const raw = shortcut ?? inherited;
  const { text } = useShortcutHint(raw);
  const content = typeof children === "function" ? children({ text, raw }) : (children ?? text);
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
        root?.close(e.nativeEvent);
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
    container,
    modal = false,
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
  const labelling = usePanelLabelling();

  const effectiveAnchor = ctrlAnchor ?? anchor;

  const updatePayload = (nextPayload: TPayload | undefined): void => {
    setPayload(nextPayload);
    onPayloadChange?.(nextPayload);
  };

  const request = (next: boolean, details: PopoverChangeDetails<TReturn>): void => {
    onOpenChange?.(next, details);
    if (details.canceled) return;
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    controller?._setState({ open: next, payload, anchor: effectiveAnchor });
    if (!next) {
      controller?._resolve(details.reason, details.returnValue, details.source);
    }
  };
  const registerAnchor = useCallback((element: HTMLElement | null) => {
    setAnchor((previous) => (previous === element ? previous : element));
  }, []);
  const registerArrow = useCallback((element: HTMLElement | null) => {
    arrowRef.current = element;
  }, []);
  const arrow = useCallback(() => arrowRef.current ?? undefined, []);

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
        latestRef.current.request(true, createDetails({ reason: "imperative" }));
      },
      close: (returnValue, reason = "imperative") => {
        latestRef.current.request(false, { ...createDetails({ reason }), returnValue });
      },
      toggle: (options, details) => {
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
        latestRef.current.request(
          willOpen,
          createDetails({ reason: details?.reason ?? "imperative", event: details?.event }),
        );
      },
    });
  }, [controller]);

  return (
    <PopoverContext.Provider
      value={{
        open,
        panelId,
        anchor: effectiveAnchor,
        payload,
        modal: modal === true || modal === "trap-focus",
        placement: pickPlacement(props),
        container: typeof container === "function" ? container() : container,
        arrow,
        press: (details) => request(!open, createDetails(details)),
        close: (event) => request(false, createDetails({ reason: "close-press", event })),
        request: request as (next: boolean, details: PopoverChangeDetails) => void,
        registerAnchor,
        registerArrow,
        labelling,
        titleId: panelId + "-title",
        descriptionId: panelId + "-description",
      }}
    >
      {children}
    </PopoverContext.Provider>
  );
}
Popover.displayName = "Popover";
