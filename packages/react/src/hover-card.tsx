/**
 * @stable
 */
import {
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ComponentProps, ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { hoverCardPrimitive } from "@bevelo/core";
import {
  asHTMLElement,
  assignRef,
  definedProps,
  idlePartState,
  joinClassNames,
  pickDOMAttrs,
  pickPlacement,
  requireScope,
  singleElementChild,
  useCompoundPart,
  useCompoundShape,
  useOpenChangeComplete,
} from "./compound-helpers";
import { bindFocusFlow, hoverCapability } from "@bevelo/dom";
import { trackKeyboardFocus } from "@bevelo/core";
import type { HoverPopupChangeDetails } from "@bevelo/core/primitives/tooltip";
import type {
  Child,
  LayerPhase,
  Placement,
  PopupPlacementProps,
  PrimitiveHoverCardApi,
  Schedule,
} from "@bevelo/core";
import { descriptionNodes, reactAttributes } from "./describe";
import { descriptionChannel } from "./slot-content";
import { usePart, usePrimitive } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { PortalTargetProvider } from "./portal-context";
import { renderElement } from "./primitive";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import { resolveClassName } from "./state-class";
import type { StateClassName } from "./state-class";
import { createHoverIntent } from "./hover-intent";
import type { HoverIntent, HoverIntentHost } from "./hover-intent";

// The headless path for the hover card.
//
// `hoverCardPrimitive` owns the open value, the two longer delays, the hover
// gate and the panel's attributes; this file owns the element. The split is the
// same one ./tooltip documents, and for the same reason (the kernel has no
// element): the portal, the position binding, the presence observer
// and the Escape listener are here, and the phase they observe is reported back
// through `api.setPhase` so the primitive stays the only writer of
// data-starting-style / data-ending-style / inert / hidden.
//
// Three differences from the tooltip are the component's own:
//
// - It has no role of its own (a `label` makes it a named group), and keyboard
//   focus can enter it: Tab from the trigger moves into the card, Tab from its
//   last stop moves on past the trigger and closes it, and Escape inside it
//   closes it and hands focus back to the trigger.
// - One card serves several triggers. The trigger that opened the card (or took
//   keyboard focus last) is the anchor, and Tab or the pointer moving to another
//   trigger moves the card to it, with that trigger's payload, rather than
//   closing it. The pointer and focus rules are ./hover-intent's, shared with
//   the popover.
// - Its children are the card's content, so they are rendered directly inside
//   the panel rather than into a content slot — and only while the card is
//   showing, because unlike a tooltip's text they are not part of any
//   accessible description that has to survive the closed state. `showing` is
//   open-or-exiting, so a closing card keeps its content while it fades instead
//   of animating an empty box.

/**
 * The root part's state, as a render function sees it. Not exported: the
 * package's public surface for this subpath is `HoverCard` and `HoverCardProps`,
 * as it was before the migration.
 */
interface HoverCardPartState {
  readonly open: boolean;
  readonly phase: LayerPhase;
  readonly showing: boolean;
  readonly state: "open" | "closed";
}

/** The state a content's function child and class name read. */
export interface HoverCardContentState<TPayload = unknown> {
  readonly open: boolean;
  readonly payload: TPayload | undefined;
}

export type HoverCardProps = PopupPlacementProps & {
  /** The host's value. A present value makes the card controlled. */
  open?: boolean | undefined;
  /** What is shown when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** How long show() waits before opening, in milliseconds. */
  openDelay?: number | undefined;
  /** How long hide() waits before closing, in milliseconds. */
  closeDelay?: number | undefined;
  /** Whether the card refuses to open, like a disabled trigger. */
  disabled?: boolean | undefined;
  /** The anchor element; read again on every reposition. */
  anchor?: (() => Element | undefined) | undefined;
  /** Preferred side; flips when there is no room. `side`/`align` compose into this. */
  placement?: Placement | undefined;
  /** Gap between the anchor and the card, in pixels. */
  offset?: PopupPlacementProps["offset"] | undefined;
  /** Accessible name for the card. */
  label?: string | undefined;
  /**
   * Distance kept between the arrow and the card's corners when the arrow
   * would otherwise point outside the card.
   */
  arrowPadding?: number | undefined;
  /**
   * The element the card portals into. Defaults to the document body; supply
   * one to render inside a shadow root, an iframe or a stacking context.
   */
  container?: HTMLElement | DocumentFragment | (() => HTMLElement | DocumentFragment | undefined) | undefined;
  /** The arrow element, positioned along the card's anchor-facing edge. */
  arrow?: (() => HTMLElement | undefined) | undefined;
  /** The preview content: descriptions, or React content for the panel body. */
  children?: ReactNode | readonly Child[] | undefined;
  /** Reported whenever the open value changes, with the reason and the event behind it. */
  onOpenChange?: ((open: boolean, details: HoverPopupChangeDetails) => void) | undefined;
  /**
   * Reported when an open card moves to another trigger, with that trigger's
   * `payload` and the event that moved it.
   */
  onPayloadChange?: ((payload: unknown, details: HoverPopupChangeDetails) => void) | undefined;
  /** Reported once the card has finished opening or closing, after its motion. */
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  /** The clock the delays run on. Defaults to setTimeout. */
  schedule?: Schedule | undefined;
  className?: StateClassName<HoverCardContentState> | undefined;
  style?: CSSProperties | undefined;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<HoverCardPartState>, HoverCardPartState> | undefined;
  /** Receives the panel element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives `show()` and `close()` while the card is mounted. */
  controller?: Controller<PrimitiveHoverCardApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** Where the panel sits before the engine places it. */
const BASE_STYLE: CSSProperties = { position: "fixed", left: "0", top: "0" };

interface HoverCardCompoundScope {
  readonly props: HoverCardProps;
  readonly controller: Controller<PrimitiveHoverCardApi>;
  readonly anchorEl: HTMLElement | null;
  readonly open: boolean;
  readonly payload: unknown;
  readonly intent: HoverIntent;
  readonly registerCard: (el: HTMLElement | null) => void;
  readonly registerArrow: (el: HTMLElement | null) => void;
  readonly arrow: () => HTMLElement | undefined;
  readonly registerTrigger: (el: HTMLElement) => void;
  readonly unregisterTrigger: (el: HTMLElement) => void;
  readonly setTriggerPayload: (el: HTMLElement, payload: unknown) => void;
  readonly reportOpen: (open: boolean, details: HoverPopupChangeDetails) => void;
  readonly registerPart: () => () => void;
}

const HoverCardCompoundContext = createContext<HoverCardCompoundScope | null>(null);

/** A trigger's state, as its class name and render function read it. */
function triggerState(open: boolean): PrimitiveState {
  return idlePartState({ state: open ? "open" : "closed", open, expanded: open });
}

export type HoverCardTriggerProps = Omit<ComponentPropsWithoutRef<"span">, "className" | "children"> & {
  readonly href?: string | undefined;
  readonly children?: ReactNode | undefined;
  /** A class name, or one computed from the trigger's open state. */
  readonly className?: StateClassName<PrimitiveState> | undefined;
  /** Replace the trigger's element. It receives the attributes and the state. */
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The data the card shows while this trigger is the one it is anchored to. */
  readonly payload?: unknown;
};

export function HoverCardTrigger({
  href,
  children,
  className,
  style,
  payload,
  render,
  ...rest
}: HoverCardTriggerProps): ReactElement {
  const ctx = useContext(HoverCardCompoundContext);
  useCompoundPart(ctx?.registerPart);
  const [element, setElement] = useState<HTMLElement | null>(null);
  const single = render === undefined ? singleElementChild(children) : undefined;
  const hostRef = useRef<Ref<unknown> | undefined>(undefined);
  hostRef.current = single?.props["ref"] as Ref<unknown> | undefined;
  const open = ctx !== null && ctx.open && ctx.anchorEl === element;
  const state = triggerState(open);
  const resolvedClassName = resolveClassName(className, state);

  const intent = ctx?.intent;
  const registerTrigger = ctx?.registerTrigger;
  const unregisterTrigger = ctx?.unregisterTrigger;
  const setTriggerPayload = ctx?.setTriggerPayload;

  const setRef = useCallback((value: unknown) => {
    setElement(asHTMLElement(value));
    assignRef(hostRef.current, value);
  }, []);

  useLayoutEffect(() => {
    if (element !== null && setTriggerPayload !== undefined) {
      setTriggerPayload(element, payload);
    }
  });

  useLayoutEffect(() => {
    if (element === null || registerTrigger === undefined || unregisterTrigger === undefined) {
      return;
    }
    registerTrigger(element);
    return () => unregisterTrigger(element);
  }, [element, registerTrigger, unregisterTrigger]);

  useLayoutEffect(() => {
    if (element === null || intent === undefined) {
      return;
    }
    trackKeyboardFocus(element.ownerDocument);
    const enter = (event: PointerEvent): void => intent.enter(event, element);
    const leave = (event: PointerEvent): void => intent.leave(event, element);
    const focus = (event: FocusEvent): void => intent.focus(event, element);
    const blur = (event: FocusEvent): void => intent.blur(event);
    element.addEventListener("pointerenter", enter);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("focusin", focus);
    element.addEventListener("focusout", blur);
    return () => {
      element.removeEventListener("pointerenter", enter);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("focusin", focus);
      element.removeEventListener("focusout", blur);
    };
  }, [element, intent]);

  if (render !== undefined) {
    const part: PartElementProps<PrimitiveState> = {
      ...(rest as Record<string, unknown>),
      ...(href === undefined ? {} : { href }),
      ...(resolvedClassName === undefined ? {} : { className: resolvedClassName }),
      ...(style === undefined ? {} : { style }),
      ...reactAttributes(href === undefined ? "span" : "a", {
        "data-slot": "hover-card-trigger",
        "data-state": open ? "open" : "closed",
        ...(open ? { "data-open": "" } : {}),
      }),
      ref: setRef,
    };
    return renderElement(
      href === undefined ? "span" : "a",
      part,
      render,
      state,
    ) as ReactElement;
  }
  if (single) {
    return cloneElement(single, {
      "data-slot": "hover-card-trigger",
      ...rest,
      ...(href !== undefined ? { href } : {}),
      ...(resolvedClassName
        ? { className: joinClassNames(resolvedClassName, single.props["className"] as string | undefined) }
        : {}),
      ...(style ? { style: { ...(single.props["style"] as CSSProperties | undefined), ...style } } : {}),
      ref: setRef,
    });
  }
  if (href !== undefined) {
    return (
      <a {...(rest as ComponentPropsWithoutRef<"a">)} data-slot="hover-card-trigger" href={href} className={resolvedClassName} style={style} ref={setRef}>
        {children}
      </a>
    );
  }
  return (
    <span {...rest} data-slot="hover-card-trigger" className={resolvedClassName} style={style} ref={setRef}>
      {children}
    </span>
  );
}
HoverCardTrigger.displayName = "HoverCardTrigger";

export type HoverCardContentProps = Omit<ComponentPropsWithoutRef<"div">, "children" | "className"> &
  PopupPlacementProps & {
    /** The card's content, or a function of its open state and the anchored trigger's payload. */
    readonly children?: ReactNode | ((state: HoverCardContentState) => ReactNode) | undefined;
    /** A class name, or one computed from the card's open state. */
    readonly className?: StateClassName<HoverCardContentState> | undefined;
    /** An element, selector or probe to position against, when not the trigger. */
    readonly anchor?: Element | string | (() => Element | undefined) | null | undefined;
  };

/** The card: mounts the panel against the trigger. Placement props set here win over the root's. */
export function HoverCardContent(props: HoverCardContentProps): ReactNode {
  const ctx = requireScope(useContext(HoverCardCompoundContext), "HoverCardContent", "HoverCard");
  useCompoundPart(ctx.registerPart);
  const {
    children,
    className,
    style,
    anchor: contentAnchor,
    ...rest
  } = props;
  const root = ctx.props;
  const anchorEl = ctx.anchorEl;
  const hostRef = root.ref;
  const registerCard = ctx.registerCard;
  const ref = useCallback(
    (el: HTMLElement | null) => {
      registerCard(el);
      assignRef(hostRef, el);
    },
    [registerCard, hostRef],
  );
  const contentState: HoverCardContentState = { open: ctx.open, payload: ctx.payload };
  const content = typeof children === "function" ? children(contentState) : children;
  const anchor =
    contentAnchor === undefined || contentAnchor === null
      ? (root.anchor ?? (() => anchorEl ?? undefined))
      : typeof contentAnchor === "string"
        ? () => {
            const doc = anchorEl?.ownerDocument ?? (typeof document === "undefined" ? undefined : document);
            return doc?.querySelector(contentAnchor) ?? undefined;
          }
        : typeof contentAnchor === "function"
          ? contentAnchor
          : () => contentAnchor;
  return (
    <HoverCardSurface
      {...root}
      ref={ref}
      onOpenChange={ctx.reportOpen}
      controller={root.controller ?? ctx.controller}
      anchor={anchor}
      arrow={root.arrow ?? ctx.arrow}
      className={resolveClassName(className ?? root.className, contentState)}
      style={style ?? root.style}
      {...pickPlacement(root, rest)}
      {...pickDOMAttrs(rest)}
      children={content ?? null}
    />
  );
}
HoverCardContent.displayName = "HoverCardContent";

/** The arrow: slides along the card's edge to point at the link. */
export function HoverCardArrow(props: ComponentProps<"div">): ReactElement {
  const ctx = useContext(HoverCardCompoundContext);
  return (
    <div
      data-slot="arrow"
      {...props}
      ref={(el) => {
        ctx?.registerArrow(el);
        assignRef(props.ref, el);
      }}
    />
  );
}
HoverCardArrow.displayName = "HoverCardArrow";

/**
 * A preview card that opens while its trigger is hovered or focused.
 *
 * Written with parts (HoverCardTrigger and HoverCardContent) the root publishes
 * its props through context and the content mounts the card, so a part works at
 * any depth. Written without parts it is the card itself, with `children` as its
 * content and `anchor` naming what it opens against. useCompoundShape tells the
 * two apart.
 */
export function HoverCard(props: HoverCardProps): ReactElement {
  const shape = useCompoundShape(props.children);
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [card, setCard] = useState<HTMLElement | null>(null);
  const [payload, setPayload] = useState<unknown>(undefined);
  const [localOpen, setLocalOpen] = useState(props.defaultOpen === true);
  const open = props.disabled === true ? false : (props.open ?? localOpen);
  useOpenChangeComplete(open, props.onOpenChangeComplete);
  const controllerRef = useRef(createHoverCardController());
  const live = useRef({ props, open, anchorEl, card });
  live.current = { props, open, anchorEl, card };
  // The trigger the card is anchored to, updated as soon as it changes, so two
  // gestures in one tick see the same answer. Every trigger's payload is kept here.
  const active = useRef<HTMLElement | null>(null);
  const triggers = useRef(new Set<HTMLElement>());
  const payloads = useRef(new WeakMap<HTMLElement, unknown>());

  const registerCard = useCallback((el: HTMLElement | null) => {
    setCard((prev) => (prev === el ? prev : el));
  }, []);
  const arrowRef = useRef<HTMLElement | null>(null);
  const registerArrow = useCallback((el: HTMLElement | null) => {
    arrowRef.current = el;
  }, []);
  const arrow = useCallback(() => arrowRef.current ?? undefined, []);
  const reportOpen = useCallback((next: boolean, details: HoverPopupChangeDetails) => {
    setLocalOpen(next);
    live.current.props.onOpenChange?.(next, details);
  }, []);
  const registerTrigger = useCallback((el: HTMLElement) => {
    triggers.current.add(el);
    if (active.current === null) {
      active.current = el;
      setAnchorEl(el);
      setPayload(payloads.current.get(el));
    }
  }, []);
  const unregisterTrigger = useCallback((el: HTMLElement) => {
    triggers.current.delete(el);
    if (active.current !== el) {
      return;
    }
    const next = [...triggers.current][0] ?? null;
    active.current = next;
    setAnchorEl(next);
    setPayload(next === null ? undefined : payloads.current.get(next));
  }, []);
  const setTriggerPayload = useCallback((el: HTMLElement, value: unknown) => {
    payloads.current.set(el, value);
    if (active.current === el) {
      setPayload(value);
    }
  }, []);
  // The trigger a pointer or focus moved to becomes the anchor. An open card that
  // moves is reported with the new trigger's payload and the event that moved it.
  const activate = useCallback((trigger: HTMLElement, event: Event) => {
    const previous = active.current;
    if (previous === trigger) {
      return;
    }
    active.current = trigger;
    const next = payloads.current.get(trigger);
    setAnchorEl(trigger);
    setPayload(next);
    if (previous !== null && live.current.open) {
      const reason = event.type === "focusin" ? "trigger-focus" : "trigger-hover";
      live.current.props.onPayloadChange?.(next, { reason, event });
    }
  }, []);

  const hostRef = useRef<HoverIntentHost>(null as unknown as HoverIntentHost);
  hostRef.current = {
    api: () => live.current.props.controller ?? controllerRef.current,
    panel: () => live.current.card,
    isTrigger: (node) => node instanceof Node && [...triggers.current].some((el) => el.contains(node)),
    activate,
  };
  const [intent] = useState(() => createHoverIntent(() => hostRef.current));
  useLayoutEffect(() => () => intent.dispose(), [intent]);
  useLayoutEffect(() => {
    if (!open) intent.forget();
  }, [open, intent]);

  useLayoutEffect(() => {
    if (!card) return;
    const enter = (event: PointerEvent): void => intent.enterPanel(event);
    const leave = (event: PointerEvent): void => intent.leavePanel(event);
    const blur = (event: FocusEvent): void => intent.blurPanel(event);
    const keydown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      const api = live.current.props.controller ?? controllerRef.current;
      if (!api.isOpen()) return;
      event.preventDefault();
      live.current.anchorEl?.focus();
      api.close({ reason: "escape-key", event });
    };
    card.addEventListener("pointerenter", enter);
    card.addEventListener("pointerleave", leave);
    card.addEventListener("focusout", blur);
    card.addEventListener("keydown", keydown);
    return () => {
      card.removeEventListener("pointerenter", enter);
      card.removeEventListener("pointerleave", leave);
      card.removeEventListener("focusout", blur);
      card.removeEventListener("keydown", keydown);
    };
  }, [card, intent]);

  // The card is portalled away from its trigger; while it is open with something
  // to tab to, Tab moves between them as if the card sat right after the trigger.
  // A card with no tab stop is skipped by Tab, so Tab goes on to the next trigger.
  useLayoutEffect(() => {
    if (!open || !card || !anchorEl) return;
    return bindFocusFlow(card, () => live.current.anchorEl, { skipEmpty: true });
  }, [open, card, anchorEl]);

  return (
    <HoverCardCompoundContext.Provider
      value={{
        props,
        controller: controllerRef.current,
        anchorEl,
        open,
        payload,
        intent,
        registerCard,
        registerArrow,
        arrow,
        registerTrigger,
        unregisterTrigger,
        setTriggerPayload,
        reportOpen,
        registerPart: shape.register,
      }}
    >
      {shape.compound ? (props.children as ReactNode) : <HoverCardSurface {...props} />}
    </HoverCardCompoundContext.Provider>
  );
}

function HoverCardSurface(props: HoverCardProps): ReactElement {
  const {
    open,
    defaultOpen,
    openDelay,
    closeDelay,
    disabled,
    anchor,
    placement: placementProp,
    offset: offsetProp,
    side,
    align,
    alignOffset,
    padding,
    boundary,
    label = "",
    arrow,
    arrowPadding,
    container,
    children,
    onOpenChange,
    onPayloadChange: _onPayloadChange,
    onOpenChangeComplete: _onOpenChangeComplete,
    schedule,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const description = descriptionChannel(children);
  const content = description === undefined ? (children as ReactNode) : descriptionNodes(description);

  const handle = usePrimitive(hoverCardPrimitive, definedProps({
    open: disabled === true ? false : open,
    defaultOpen: disabled === true ? false : defaultOpen,
    openDelay,
    closeDelay,
    label,
    onOpenChange,
    schedule,
    anchor,
    placement: placementProp,
    side,
    align,
    offset: offsetProp,
    alignOffset,
    padding,
    boundary,
    arrow,
    arrowPadding,
    canHover: hoverCapability,
  }));

  const api = handle.api;
  useControllerAttach(controller, api);
  const state = handle.state as unknown as HoverCardPartState;

  const containerElement =
    typeof container === "function" ? container() : container;

  return (
    <PortalTargetProvider container={containerElement}>
      {usePart<HoverCardPartState>(
        handle,
        "root",
        {
          ...element,
          className,
          style: style === undefined ? BASE_STYLE : { ...BASE_STYLE, ...style },
          ...(ref === undefined ? {} : { ref }),
          children: state.showing ? content : null,
        },
        render,
        { portal: true, portalTarget: containerElement },
      )}
    </PortalTargetProvider>
  ) as ReactElement;
}

HoverCard.displayName = "HoverCard";

/** A controller for a `HoverCard`: its `show()` and `close()`, once it is mounted. */
export function createHoverCardController(): Controller<PrimitiveHoverCardApi> {
  return createController<PrimitiveHoverCardApi>();
}

// The compatibility names for this entry.
export * from "./compat/hover-card";
