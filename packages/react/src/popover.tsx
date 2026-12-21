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
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentProps, ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { useSyncExternalStore } from "react";
import { createDetails, HOVER_CARD_OPEN_DELAY } from "@bevelo/core";
import { hoverCapability } from "@bevelo/dom";
import { listen } from "@bevelo/runtime/events";
import type {
  ChangeDetails,
  DismissAttemptDetails,
  PopupPlacement,
  PopupPlacementProps,
  PositionAnchor,
} from "@bevelo/core";
import type { PrimitivePopoverApi, PrimitivePopoverDismissible, PrimitivePopoverFinalFocus, PrimitivePopoverInitialFocus, PrimitivePopoverOutsidePressConsumption } from "@bevelo/core/primitives/popover";
import { Popover as PopoverSurface } from "./popover-surface";
import { createController } from "./controller";
import type { Controller } from "./controller";
import { createHoverIntent } from "./hover-intent";
import type { HoverIntent, HoverIntentApi, HoverIntentHost } from "./hover-intent";
import { reactAttributes } from "./describe";
import { renderElement } from "./primitive";
import { registerShortcut, useShortcutHint } from "./shortcuts";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import {
  asHTMLElement,
  assignRef,
  createOverlayController,
  idlePartState,
  isIconOnlyChild,
  joinClassNames,
  pickDOMAttrs,
  pickPanelHandlers,
  type PanelEventHandlers,
  panelLabelAttrs,
  pickPlacement,
  requireScope,
  singleElementChild,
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
  readonly placement?: PopupPlacement | undefined;
  /** Gap between the anchor and the panel, in pixels. */
  readonly offset?: PopupPlacementProps["offset"] | undefined;
  /** `"trap-focus"` traps focus alone; `true` also makes the page inert and locks scroll. */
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
  /**
   * Opens while the trigger is hovered, and closes once the pointer has left both
   * the trigger and the panel. A touch never counts as a hover, and keyboard focus
   * does not open the panel.
   */
  readonly openOnHover?: boolean | undefined;
  /** How long a hover waits before opening the panel, in milliseconds. */
  readonly delay?: number | undefined;
  /** How long a hover that has left waits before closing the panel, in milliseconds. */
  readonly closeDelay?: number | undefined;
  /**
   * When false, Escape and an outside press are refused and reported through
   * `onDismissAttempt`, and the panel stays open. The trigger and the close
   * button still close it.
   * @defaultValue true
   */
  readonly dismissible?: PrimitivePopoverDismissible | undefined;
  /** How much of an outside press the panel keeps from the page. */
  readonly consumeOutsidePress?: PrimitivePopoverOutsidePressConsumption | undefined;
  /** Reports a dismissal `dismissible` refused, with the reason and the event behind it. */
  readonly onDismissAttempt?: ((details: DismissAttemptDetails<string>) => void) | undefined;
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

/**
 * The roles a popover panel may take: a dialog, or a menu or listbox the host builds inside it.
 * A panel with no role is a dialog.
 */
export type PopoverPanelRole = "dialog" | "alertdialog" | "menu" | "listbox";

/** Props of the panel. Placement props set here win over the root's. */
export interface PopoverContentProps<TPayload = unknown>
  extends PopupPlacementProps,
    PanelEventHandlers {
  /** The panel's ARIA role. The panel composes the handlers it writes with the host's. */
  readonly role?: PopoverPanelRole | undefined;
  readonly children?: ReactNode | ((state: { payload: TPayload | undefined }) => ReactNode);
  /** Accessible name of the panel. */
  readonly label?: string | undefined;
  readonly anchor?: PositionAnchor | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly placement?: PopupPlacement | undefined;
  readonly offset?: PopupPlacementProps["offset"] | undefined;
  readonly arrowPadding?: number | undefined;
  /** Where focus goes when the panel opens: the first tabbable (the default), the panel itself, nowhere, or a selector/element/probe inside the panel. */
  readonly initialFocus?: PrimitivePopoverInitialFocus | undefined;
  /** Where focus goes when the panel closes while focus is inside it. */
  readonly finalFocus?: PrimitivePopoverFinalFocus | undefined;
  /** Renders the panel where it is written, with no portal and no positioning. */
  readonly inline?: boolean | undefined;
  /** Keeps the closed panel in the document, preserving its content state. Defaults to true. */
  readonly keepMounted?: boolean | undefined;
  /** Reports that the panel finished opening or closing, after any animation. */
  readonly onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

/** Props of a popover arrow element. */
export type PopoverArrowProps = ComponentProps<"div">;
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
// The root's context: the one open value, the anchor and the panel's options.
// ---------------------------------------------------------------------------

interface PopoverRoot {
  readonly open: boolean;
  readonly panelId: string;
  /** The element, rectangle, point or selector the panel is positioned against. */
  readonly anchor: PositionAnchor | null;
  readonly payload: unknown;
  readonly modal: boolean | "trap-focus";
  /** The root's placement props; the content's own win over these. */
  readonly placement: Record<string, unknown>;
  readonly container: HTMLElement | DocumentFragment | null | undefined;
  readonly arrow: () => HTMLElement | undefined;
  /** Opens or closes from a trigger's press or shortcut. */
  readonly press: (details: OverlayPressDetails, trigger: HTMLElement | null) => void;
  /** The pointer entered or left a trigger. */
  readonly hover: (event: PointerEvent, trigger: HTMLElement) => void;
  /** The root's own trigger the panel belongs to: the last one used, or the first one mounted. */
  readonly activeTrigger: HTMLElement | null;
  readonly close: (event?: Event) => void;
  readonly request: (next: boolean, details: PopoverChangeDetails) => void;
  readonly registerTrigger: (element: HTMLElement) => void;
  readonly unregisterTrigger: (element: HTMLElement) => void;
  readonly registerArrow: (element: HTMLElement | null) => void;
  /** The title and description the panel renders, which name and describe it. */
  readonly labelling: PanelLabelling;
  readonly titleId: string;
  readonly descriptionId: string;
  readonly openDelay: number | undefined;
  readonly closeDelay: number | undefined;
  readonly dismissible: PrimitivePopoverDismissible;
  readonly consumeOutsidePress: PrimitivePopoverOutsidePressConsumption | undefined;
  readonly onDismissAttempt: ((details: DismissAttemptDetails<string>) => void) | undefined;
  /** The hover rules, shared with the hover card. */
  readonly intent: HoverIntent;
  /** Attached to the panel's api, so the hover rules can open and close it. */
  readonly hoverController: Controller<PrimitivePopoverApi>;
  readonly registerPanel: (element: HTMLElement | null) => void;
}

const PopoverContext = /* @__PURE__ */ createContext<PopoverRoot | null>(null);
const PopoverShortcutContext = /* @__PURE__ */ createContext<string>("");

function usePopoverRoot(part: string): PopoverRoot {
  return requireScope(useContext(PopoverContext), part, "Popover");
}

// ---------------------------------------------------------------------------
// The parts
// ---------------------------------------------------------------------------

/** The state a trigger's render function reads; a trigger has no machine. */
function triggerState(open: boolean): PrimitiveState {
  return idlePartState({ state: open ? "open" : "closed", open, expanded: open });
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
    : Boolean(root?.open && (root.activeTrigger === null || root.activeTrigger === element));
  const panelId = root?.panelId;
  const resolvedClassName =
    typeof className === "function" ? className(triggerState(isTriggerOpen)) : className;

  const latest = useRef({ root, controller, payload, hasPayload: "payload" in props });
  latest.current = { root, controller, payload, hasPayload: "payload" in props };
  const elementRef = useRef<HTMLElement | null>(null);

  const setRef = useCallback((value: unknown) => {
    const resolved = asHTMLElement(value);
    const previous = elementRef.current;
    elementRef.current = resolved;
    setElement((prev) => (prev === resolved ? prev : resolved));
    if (!latest.current.controller && previous !== resolved) {
      if (previous !== null) latest.current.root?.unregisterTrigger(previous);
      if (resolved !== null) latest.current.root?.registerTrigger(resolved);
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
      cur.root?.press({ reason, event }, elementRef.current);
    }
  }, []);

  // Closed, the shortcut lives in the trigger's layer and pauses under any
  // layer above it. Open, its own popover is that layer, so it belongs to the
  // page and still closes what it opened.
  useEffect(() => {
    if (!shortcut || (!isTriggerOpen && !element)) {
      return;
    }
    return registerShortcut(
      shortcut,
      (event) => press("shortcut", event),
      isTriggerOpen || !element ? {} : { element },
    );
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

  // The root decides whether a hover opens the panel, so a trigger connected
  // only through a controller reports its hovers too.
  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const hover = (event: PointerEvent) => {
      const cur = latest.current;
      if (cur.controller) {
        cur.controller._hover(event, element, cur.hasPayload ? { payload: cur.payload as TPayload } : {});
      } else {
        cur.root?.hover(event, element);
      }
    };
    const offEnter = listen(element, "pointerenter", hover);
    const offLeave = listen(element, "pointerleave", hover);
    return () => {
      offEnter();
      offLeave();
    };
  }, [element]);

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    return listen(element, "click", (event) => press("trigger-press", event), true);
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
        "data-slot": "popover-trigger",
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
      renderElement("button", part, render, triggerState(isTriggerOpen)) as ReactElement,
    );
  }
  if (cloneTarget) {
    return withShortcut(cloneElement(cloneTarget, {
      "data-slot": "popover-trigger",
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
    <button {...rest} data-slot="popover-trigger" type="button" className={resolvedClassName} style={style} ref={setRef} onClick={hostOnClick}>
      {children}
    </button>,
  );
}
PopoverTrigger.displayName = "PopoverTrigger";

/** The panel: mounts the core popover against the root's anchor, with the host's content. */
export function PopoverContent<TPayload = unknown>(props: PopoverContentProps<TPayload>): ReactNode {
  const root = usePopoverRoot("PopoverContent");
  const {
    children,
    label,
    anchor: customAnchor,
    className,
    style,
    initialFocus,
    finalFocus,
    inline,
    keepMounted,
    onOpenChangeComplete,
    role,
    ...rest
  } = props;
  // The host's handlers reach the panel element; the two the panel writes itself
  // are composed with it below, not overridden.
  const handlers = pickPanelHandlers(rest) as PanelEventHandlers;
  const surface = useRef<HTMLElement | null>(null);
  const latest = useRef(root);
  latest.current = root;
  const { open, panelId } = root;

  useEffect(() => {
    const el = surface.current;
    if (!el || !open) return;
    return listen(el, "submit", (event: SubmitEvent) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || form.getAttribute("method") !== "dialog") {
        return;
      }
      event.preventDefault();
      const submitter = event.submitter as HTMLButtonElement | null;
      latest.current.request(
        false,
        Object.assign(
          createDetails({ reason: submitter?.value === "cancel" ? "close-press" : "submit", event }),
          { returnValue: submitter?.value },
        ),
      );
    });
  }, [open]);

  useLayoutEffect(() => {
    const element = surface.current;
    if (element) {
      element.id = panelId;
    }
  });

  const setSurfaceRef = useCallback(
    (element: HTMLElement | null) => {
      surface.current = element;
      root.registerPanel(element);
    },
    [root.registerPanel],
  );

  const content =
    (typeof children === "function"
      ? children({ payload: root.payload as TPayload | undefined })
      : children) ?? [];
  const readAnchor = useCallback(() => {
    const explicit = typeof customAnchor === "function" ? customAnchor() : customAnchor;
    const current = explicit ?? latest.current.anchor ?? undefined;
    return typeof current === "function" ? current() : current;
  }, [customAnchor]);
  const placement = pickPlacement(root.placement, rest);
  const container = root.container;
  const ids = root.labelling.ids;
  // A label wins; then the title; with neither, the trigger's own name.
  const anchorElement = asHTMLElement(root.anchor);
  const naming =
    label !== undefined && label !== ""
      ? {}
      : ids.title === null && anchorElement?.id
        ? { "aria-labelledby": anchorElement.id }
        : {};

  return (
    <PopoverSurface
      ref={setSurfaceRef}
      anchor={readAnchor}
      arrow={root.arrow}
      open={open}
      controller={root.hoverController}
      dismissible={root.dismissible}
      consumeOutsidePress={root.consumeOutsidePress}
      {...(keepMounted === undefined ? {} : { keepMounted })}
      {...(root.onDismissAttempt === undefined ? {} : { onDismissAttempt: root.onDismissAttempt })}
      openDelay={root.openDelay}
      closeDelay={root.closeDelay}
      initialFocus={root.intent.openedByHover() ? "none" : (initialFocus ?? "first")}
      finalFocus={finalFocus}
      inline={inline}
      modal={root.modal}
      {...placement}
      {...(container !== undefined && container !== null ? { container } : {})}
      className={className}
      style={style}
      // React's own events, so a popup rendered inside the panel counts as part of it.
      onPointerEnter={(event) => {
        handlers.onPointerEnter?.(event);
        root.intent.enterPanel(event.nativeEvent);
      }}
      onPointerLeave={(event) => {
        handlers.onPointerLeave?.(event);
        root.intent.leavePanel(event.nativeEvent);
      }}
      {...panelLabelAttrs(label !== undefined && label !== "" ? { ...ids, title: null } : ids)}
      {...naming}
      {...pickDOMAttrs(rest)}
      {...handlers}
      {...(role === undefined ? {} : { role })}
      label={label ?? ""}
      onOpenChange={(next, details) =>
        latest.current.request(
          next,
          createDetails({ reason: details?.reason ?? "dismiss", event: details?.event }),
        )
      }
      {...(onOpenChangeComplete === undefined ? {} : { onOpenChangeComplete })}
      children={content}
    />
  );
}
PopoverContent.displayName = "PopoverContent";

export function PopoverArrow(props: PopoverArrowProps): ReactElement {
  const root = useContext(PopoverContext);
  const { className, style, ref, ...rest } = props;
  return (
    <div
      data-slot="arrow"
      className={className}
      style={style}
      {...rest}
      ref={(el) => {
        root?.registerArrow(el);
        assignRef(ref, el);
      }}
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
    },
    render,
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
    },
    render,
  ) as ReactElement;
}
PopoverClose.displayName = "PopoverClose";

// ---------------------------------------------------------------------------
// The root
// ---------------------------------------------------------------------------

function createPopoverHoverController(): Controller<PrimitivePopoverApi> {
  return createController<PrimitivePopoverApi>();
}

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
    openOnHover = false,
    delay,
    closeDelay,
    dismissible = true,
    consumeOutsidePress,
    onDismissAttempt,
  } = props;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [ctrlAnchor, setCtrlAnchor] = useState<PositionAnchor | null>(() =>
    controller?._getState().anchor ?? null,
  );
  const [payload, setPayload] = useState<TPayload | undefined>(() => controller?._getState().payload);
  const arrowRef = useRef<HTMLElement | null>(null);
  const panelId = "ui-popover-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const labelling = usePanelLabelling();
  const [hoverController] = useState(createPopoverHoverController);
  const panelRef = useRef<HTMLElement | null>(null);
  const registerPanel = useCallback((element: HTMLElement | null) => {
    panelRef.current = element;
  }, []);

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
  const triggers = useRef(new Set<HTMLElement>());
  const registerTrigger = useCallback((element: HTMLElement) => {
    triggers.current.add(element);
    setAnchor((previous) => previous ?? element);
  }, []);
  const unregisterTrigger = useCallback((element: HTMLElement) => {
    triggers.current.delete(element);
    setAnchor((previous) => (previous === element ? ([...triggers.current][0] ?? null) : previous));
  }, []);
  const registerArrow = useCallback((element: HTMLElement | null) => {
    arrowRef.current = element;
  }, []);
  const arrow = useCallback(() => arrowRef.current ?? undefined, []);

  const latestRef = useRef({ open, payload, effectiveAnchor, request, updatePayload });
  latestRef.current = { open, payload, effectiveAnchor, request, updatePayload };
  // A host may render the content only while it is open, and then there is no
  // panel to time the opening, so the root does.
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelOpen = (): void => clearTimeout(openTimer.current);
  const unmounted: HoverIntentApi = {
    show: (details) => {
      cancelOpen();
      if (latestRef.current.open || !hoverCapability()) return;
      openTimer.current = setTimeout(
        () => {
          if (latestRef.current.open) return;
          latestRef.current.request(true, createDetails({ reason: "trigger-hover", event: details?.event }));
        },
        delay ?? HOVER_CARD_OPEN_DELAY,
      );
    },
    hide: cancelOpen,
    cancel: cancelOpen,
    close: cancelOpen,
    isOpen: () => latestRef.current.open,
  };
  // What the hovered trigger opens the panel with, for a trigger with a controller.
  const hoverOptions = useRef<OverlayOpenOptions<TPayload> | undefined>(undefined);
  const hoverHost = useRef<HoverIntentHost>(null as unknown as HoverIntentHost);
  hoverHost.current = {
    api: () => (panelRef.current === null ? unmounted : hoverController),
    panel: () => panelRef.current,
    isTrigger: (node) => {
      const current = latestRef.current.effectiveAnchor;
      return node instanceof Node && current instanceof Element && current.contains(node);
    },
    activate: (trigger) => {
      // A panel that a press opened stays with the trigger that was pressed.
      if (trigger === latestRef.current.effectiveAnchor || (open && !intent.openedByHover())) return;
      if (triggers.current.has(trigger)) {
        setCtrlAnchor(null);
        setAnchor(trigger);
      } else {
        setCtrlAnchor(trigger);
      }
      const options = hoverOptions.current;
      const nextPayload = options && "payload" in options ? options.payload : payload;
      if (options && "payload" in options) {
        updatePayload(nextPayload);
      }
      controller?._setState({ open, payload: nextPayload, anchor: trigger });
    },
  };
  const [intent] = useState(() => createHoverIntent(() => hoverHost.current));
  useLayoutEffect(
    () => () => {
      intent.dispose();
      clearTimeout(openTimer.current);
    },
    [intent],
  );
  useLayoutEffect(() => {
    if (!open) intent.forget();
  }, [open, intent]);
  const hover = (event: PointerEvent, trigger: HTMLElement, options?: OverlayOpenOptions<TPayload>): void => {
    if (!openOnHover) return;
    hoverOptions.current = options;
    if (event.type === "pointerenter") intent.enter(event, trigger);
    else intent.leave(event, trigger);
  };
  // A press on the trigger whose hover opened the panel keeps it open.
  const claimPress = (): boolean => openOnHover && intent.claimPress();
  const gestures = useRef({ hover, claimPress });
  gestures.current = { hover, claimPress };
  useEffect(() => {
    if (!controller) return;
    return controller._attach({
      open: (options) => {
        const optionAnchor = options?.anchor ?? null;
        if (optionAnchor !== null) {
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
        latestRef.current.request(
          false,
          Object.assign(createDetails({ reason }), { returnValue }),
        );
      },
      toggle: (options, details) => {
        const optionAnchor = options?.anchor ?? null;
        const nextAnchor = optionAnchor ?? latestRef.current.effectiveAnchor;
        const switchingAnchor =
          latestRef.current.open &&
          optionAnchor !== null &&
          optionAnchor !== latestRef.current.effectiveAnchor;
        if (details?.reason === "trigger-press" && gestures.current.claimPress() && !switchingAnchor) {
          return;
        }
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
        if (optionAnchor !== null) {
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
      hover: (event, trigger, options) => gestures.current.hover(event, trigger, options),
    });
  }, [controller]);

  const resolvedContainer = typeof container === "function" ? container() : container;
  const resolvedPlacement = useMemo(
    () => pickPlacement(props),
    [
      props.placement,
      props.offset,
      props.side,
      props.align,
      props.alignOffset,
      props.padding,
      props.boundary,
      props.arrowPadding,
    ],
  );
  const stablePress = useCallback((details: OverlayPressDetails, trigger: HTMLElement | null) => {
    const claimed = gestures.current.claimPress();
    const moved = trigger !== null && trigger !== latestRef.current.effectiveAnchor;
    if (moved) {
      setCtrlAnchor(null);
      setAnchor(trigger);
    }
    // Another trigger takes over the open panel instead of closing it.
    if (claimed || (latestRef.current.open && moved)) return;
    latestRef.current.request(!latestRef.current.open, createDetails(details));
  }, []);
  const stableClose = useCallback(
    (event?: Event) => latestRef.current.request(false, createDetails({ reason: "close-press", event })),
    [],
  );
  const stableRequest = useCallback(
    (next: boolean, details: PopoverChangeDetails) =>
      latestRef.current.request(next, details as PopoverChangeDetails<TReturn>),
    [],
  );
  const contextValue = useMemo(
    () => ({
      open,
      panelId,
      anchor: effectiveAnchor,
      payload,
      modal,
      placement: resolvedPlacement,
      container: resolvedContainer,
      arrow,
      press: stablePress,
      hover,
      activeTrigger: anchor,
      close: stableClose,
      request: stableRequest,
      registerTrigger,
      unregisterTrigger,
      registerArrow,
      labelling,
      titleId: panelId + "-title",
      descriptionId: panelId + "-description",
      openDelay: delay,
      closeDelay,
      dismissible,
      consumeOutsidePress,
      onDismissAttempt,
      intent,
      hoverController,
      registerPanel,
    }),
    [
      open,
      panelId,
      effectiveAnchor,
      payload,
      modal,
      resolvedPlacement,
      resolvedContainer,
      arrow,
      stablePress,
      hover,
      anchor,
      stableClose,
      stableRequest,
      registerTrigger,
      unregisterTrigger,
      registerArrow,
      labelling,
      delay,
      closeDelay,
      dismissible,
      consumeOutsidePress,
      onDismissAttempt,
      intent,
      hoverController,
      registerPanel,
    ],
  );

  return (
    <PopoverContext.Provider value={contextValue}>
      {children}
    </PopoverContext.Provider>
  );
}
Popover.displayName = "Popover";

// The compatibility names for this entry.
export * from "./compat/popover";
