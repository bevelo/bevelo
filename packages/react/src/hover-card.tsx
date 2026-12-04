/**
 * @stable
 */
import {
  Fragment,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { hoverCardPrimitive } from "@bevelo/core";
import {
  joinClassNames,
  pickDOMAttrs,
  pickPlacement,
  useCompoundPart,
  useCompoundShape,
} from "./compound-helpers";
import { focusables, hoverCapability } from "@bevelo/dom";
import { isKeyboardFocus, pointerBridge, trackKeyboardFocus } from "@bevelo/core/primitives/tooltip";
import type { HoverPopupChangeDetails } from "@bevelo/core/primitives/tooltip";
import type {
  Child,
  LayerPhase,
  Placement,
  PopupPlacementProps,
  PrimitiveHoverCardApi,
  Schedule,
} from "@bevelo/core";
import { descriptionNodes } from "./describe";
import { descriptionChannel } from "./slot-content";
import { usePart, usePrimitive } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { PortalTargetProvider } from "./portal-context";
import type { PartElementProps, RenderProp } from "./primitive";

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
// Two differences from the tooltip are the component's own:
//
// - It has no role of its own (a `label` makes it a named group), and keyboard
//   focus can enter it: Tab from the trigger moves into the card, Tab from its
//   last stop moves on past the trigger and closes it, and Escape inside it
//   closes it and hands focus back to the trigger.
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

export type HoverCardProps = PopupPlacementProps & {
  /** The host's value. A present value makes the card controlled. */
  open?: boolean | undefined;
  /** What is shown when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** How long show() waits before opening, in milliseconds. */
  openDelay?: number | undefined;
  /** How long hide() waits before closing, in milliseconds. */
  closeDelay?: number | undefined;
  /** The anchor element; read again on every reposition. */
  anchor?: (() => Element | undefined) | undefined;
  /** Preferred side; flips when there is no room. `side`/`align` compose into this. */
  placement?: Placement | undefined;
  /** Gap between the anchor and the card, in pixels. */
  offset?: number | undefined;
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
  /** The clock the delays run on. Defaults to setTimeout. */
  schedule?: Schedule | undefined;
  className?: string | undefined;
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

/** Where the panel sits before the engine writes a transform. */
const BASE_STYLE: CSSProperties = { position: "fixed", left: "0", top: "0" };

interface HoverCardCompoundScope {
  readonly props: HoverCardProps;
  readonly controller: Controller<PrimitiveHoverCardApi>;
  readonly anchorEl: HTMLElement | null;
  readonly registerAnchor: (el: HTMLElement | null) => void;
  readonly registerCard: (el: HTMLElement | null) => void;
  readonly reportOpen: (open: boolean, details: HoverPopupChangeDetails) => void;
  readonly registerPart: () => () => void;
}

/** How the open card was opened, which decides what closes it. */
type Opener = "hover" | "keyboard" | "other";

interface HoverCardGestures {
  enter(event: PointerEvent): void;
  leave(event: PointerEvent): void;
  enterCard(event: PointerEvent): void;
  leaveCard(event: PointerEvent): void;
  focus(event: FocusEvent): void;
  blur(event: FocusEvent): void;
  blurCard(event: FocusEvent): void;
  escapeCard(event: KeyboardEvent): void;
  dispose(): void;
}

/**
 * Moves Tab between the trigger and the card portalled away from it, as if the
 * card sat right after the trigger: Tab from the trigger enters the card,
 * Shift+Tab from its first stop returns to the trigger, and Tab from its last
 * stop moves on to the first tabbable element after the trigger. With nothing
 * to move to, Tab is left to the browser.
 */
function bindCardTabFlow(card: HTMLElement, trigger: () => HTMLElement | null): () => void {
  const doc = card.ownerDocument;
  const onTriggerKeyDown = (event: KeyboardEvent): void => {
    const from = trigger();
    if (event.key !== "Tab" || event.shiftKey || event.defaultPrevented || from === null) {
      return;
    }
    if (!(event.target instanceof Node) || !from.contains(event.target)) {
      return;
    }
    const first = focusables(card)[0];
    if (first !== undefined) {
      event.preventDefault();
      first.focus();
    }
  };
  const onCardKeyDown = (event: KeyboardEvent): void => {
    const from = trigger();
    if (event.key !== "Tab" || event.defaultPrevented || from === null || !from.isConnected) {
      return;
    }
    const stops = focusables(card);
    const active = doc.activeElement;
    if (event.shiftKey) {
      if (stops.length === 0 || active === stops[0] || active === card) {
        event.preventDefault();
        from.focus();
      }
      return;
    }
    if (stops.length === 0 || active === stops[stops.length - 1]) {
      const next = doc.body === null
        ? undefined
        : focusables(doc.body).find(
            (el) =>
              !card.contains(el) &&
              !el.contains(from) &&
              (from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
              !from.contains(el),
          );
      if (next !== undefined) {
        event.preventDefault();
        next.focus();
      }
    }
  };
  doc.addEventListener("keydown", onTriggerKeyDown, true);
  card.addEventListener("keydown", onCardKeyDown);
  return () => {
    doc.removeEventListener("keydown", onTriggerKeyDown, true);
    card.removeEventListener("keydown", onCardKeyDown);
  };
}

function createHoverCardGestures(
  api: () => PrimitiveHoverCardApi,
  trigger: () => HTMLElement | null,
  card: () => HTMLElement | null,
): HoverCardGestures {
  let opener: Opener = "other";
  let stopBridge: (() => void) | undefined;

  const stopWatching = (): void => {
    stopBridge?.();
    stopBridge = undefined;
  };
  const inside = (node: EventTarget | null, el: HTMLElement | null): boolean =>
    node instanceof Node && el !== null && el.contains(node);
  // Someone working inside the card keeps it open.
  const focusInCard = (): boolean => {
    const el = card();
    return el !== null && el.contains(el.ownerDocument.activeElement);
  };
  const hoverOut = (event: PointerEvent): void => {
    stopWatching();
    if (!focusInCard()) {
      api().hide({ reason: "trigger-hover", event });
    }
  };

  return {
    enter(event) {
      if (event.pointerType === "touch") {
        return;
      }
      stopWatching();
      if (!api().isOpen()) {
        opener = "hover";
      }
      api().show({ reason: "trigger-hover", event });
    },
    leave(event) {
      if (event.pointerType === "touch") {
        return;
      }
      if (!api().isOpen()) {
        // Drops a pending open.
        api().hide({ reason: "trigger-hover", event });
        return;
      }
      if (opener !== "hover") {
        return;
      }
      const from = trigger();
      const to = card();
      if (from !== null && to !== null && to.isConnected && Number.isFinite(event.clientX)) {
        const within = pointerBridge(from.getBoundingClientRect(), to.getBoundingClientRect());
        if (within(event.clientX, event.clientY)) {
          // On its way to the card: open until the pointer leaves the area spanning both.
          stopWatching();
          const doc = to.ownerDocument;
          const onMove = (move: PointerEvent): void => {
            if (!within(move.clientX, move.clientY)) {
              hoverOut(move);
            }
          };
          doc.addEventListener("pointermove", onMove);
          stopBridge = () => doc.removeEventListener("pointermove", onMove);
          return;
        }
      }
      hoverOut(event);
    },
    enterCard(event) {
      if (event.pointerType === "touch") {
        return;
      }
      stopWatching();
      if (api().isOpen()) {
        // Cancels a pending close.
        api().show({ reason: "trigger-hover", event });
      }
    },
    leaveCard(event) {
      if (event.pointerType === "touch" || opener !== "hover" || inside(event.relatedTarget, trigger())) {
        return;
      }
      hoverOut(event);
    },
    focus(event) {
      const from = trigger();
      if (from === null || !isKeyboardFocus(from.ownerDocument)) {
        return;
      }
      opener = "keyboard";
      api().show({ reason: "trigger-focus", event });
    },
    blur(event) {
      if (inside(event.relatedTarget, card()) || inside(event.relatedTarget, trigger())) {
        return;
      }
      if (!api().isOpen()) {
        // Drops a pending open, so focus that moved on cannot open it later.
        api().hide({ reason: "focus-out", event });
        return;
      }
      if (opener !== "hover") {
        api().close({ reason: "focus-out", event });
      }
    },
    blurCard(event) {
      const to = event.relatedTarget;
      if (inside(to, card()) || inside(to, trigger()) || (to === null && opener === "hover")) {
        return;
      }
      api().close({ reason: "focus-out", event });
    },
    escapeCard(event) {
      if (!api().isOpen()) {
        return;
      }
      event.preventDefault();
      trigger()?.focus();
      api().close({ reason: "escape-key", event });
    },
    dispose() {
      stopWatching();
    },
  };
}
const HoverCardCompoundContext = createContext<HoverCardCompoundScope | null>(null);

export function HoverCardTrigger({
  href,
  children,
  className,
  style,
  ...rest
}: ComponentPropsWithoutRef<"span"> & {
  readonly href?: string | undefined;
}): ReactElement {
  const ctx = useContext(HoverCardCompoundContext);
  useCompoundPart(ctx?.registerPart);
  if (ctx === null) {
    if (href !== undefined) {
      return (
        <a href={href} className={className} style={style} {...(rest as ComponentPropsWithoutRef<"a">)}>
          {children}
        </a>
      );
    }
    return (
      <span className={className} style={style} {...rest}>
        {children}
      </span>
    );
  }
  const single =
    isValidElement(children) && children.type !== Fragment
      ? (children as ReactElement<Record<string, unknown>>)
      : undefined;
  if (single) {
    return cloneElement(single, {
      ...rest,
      ...(href !== undefined ? { href } : {}),
      ...(className ? { className: joinClassNames(className, single.props["className"] as string | undefined) } : {}),
      ref: (el: unknown) => ctx.registerAnchor(el instanceof HTMLElement ? el : null),
    });
  }
  if (href !== undefined) {
    return (
      <a
        {...(rest as ComponentPropsWithoutRef<"a">)}
        href={href}
        className={className}
        style={style}
        ref={(el) => ctx.registerAnchor(el)}
      >
        {children}
      </a>
    );
  }
  return (
    <span
      {...rest}
      className={className}
      style={style}
      ref={(el) => ctx.registerAnchor(el)}
    >
      {children}
    </span>
  );
}
HoverCardTrigger.displayName = "HoverCardTrigger";

/** The card: mounts the panel against the trigger. Placement props set here win over the root's. */
export function HoverCardContent(props: ComponentPropsWithoutRef<"div"> & PopupPlacementProps): ReactNode {
  const ctx = useContext(HoverCardCompoundContext);
  if (ctx === null) {
    throw new Error("<HoverCardContent> must be rendered inside <HoverCard>.");
  }
  useCompoundPart(ctx.registerPart);
  const { children, className, style, ...rest } = props;
  const root = ctx.props;
  const anchorEl = ctx.anchorEl;
  const hostRef = root.ref;
  const registerCard = ctx.registerCard;
  const ref = useCallback(
    (el: HTMLElement | null) => {
      registerCard(el);
      if (typeof hostRef === "function") {
        hostRef(el);
      } else if (hostRef !== undefined && hostRef !== null) {
        (hostRef as { current: HTMLElement | null }).current = el;
      }
    },
    [registerCard, hostRef],
  );
  return (
    <HoverCardSurface
      {...root}
      ref={ref}
      onOpenChange={ctx.reportOpen}
      controller={root.controller ?? ctx.controller}
      anchor={root.anchor ?? (() => anchorEl ?? undefined)}
      className={className ?? root.className}
      style={style ?? root.style}
      {...pickPlacement(rest)}
      {...pickDOMAttrs(rest)}
      children={children ?? null}
    />
  );
}
HoverCardContent.displayName = "HoverCardContent";

export function HoverCardArrow(props: ComponentPropsWithoutRef<"div">): ReactElement {
  return <div data-slot="arrow" {...props} />;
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
  const [localOpen, setLocalOpen] = useState(props.defaultOpen === true);
  const open = props.open ?? localOpen;
  const registerAnchor = useCallback((el: HTMLElement | null) => {
    setAnchorEl((prev) => (prev === el ? prev : el));
  }, []);
  const registerCard = useCallback((el: HTMLElement | null) => {
    setCard((prev) => (prev === el ? prev : el));
  }, []);
  const controllerRef = useRef(createHoverCardController());
  const live = useRef({ props, anchorEl, card });
  live.current = { props, anchorEl, card };
  const reportOpen = useCallback((next: boolean, details: HoverPopupChangeDetails) => {
    setLocalOpen(next);
    live.current.props.onOpenChange?.(next, details);
  }, []);
  const [gestures] = useState(() =>
    createHoverCardGestures(
      () => live.current.props.controller ?? controllerRef.current,
      () => live.current.anchorEl,
      () => live.current.card,
    ),
  );
  useEffect(() => () => gestures.dispose(), [gestures]);

  useLayoutEffect(() => {
    if (!anchorEl) return;
    trackKeyboardFocus(anchorEl.ownerDocument);
    const enter = (event: PointerEvent): void => gestures.enter(event);
    const leave = (event: PointerEvent): void => gestures.leave(event);
    const focus = (event: FocusEvent): void => gestures.focus(event);
    const blur = (event: FocusEvent): void => gestures.blur(event);
    anchorEl.addEventListener("pointerenter", enter);
    anchorEl.addEventListener("pointerleave", leave);
    anchorEl.addEventListener("focusin", focus);
    anchorEl.addEventListener("focusout", blur);
    return () => {
      anchorEl.removeEventListener("pointerenter", enter);
      anchorEl.removeEventListener("pointerleave", leave);
      anchorEl.removeEventListener("focusin", focus);
      anchorEl.removeEventListener("focusout", blur);
    };
  }, [anchorEl, gestures]);

  useLayoutEffect(() => {
    if (!card) return;
    const enter = (event: PointerEvent): void => gestures.enterCard(event);
    const leave = (event: PointerEvent): void => gestures.leaveCard(event);
    const blur = (event: FocusEvent): void => gestures.blurCard(event);
    const keydown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") gestures.escapeCard(event);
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
  }, [card, gestures]);

  // The card is portalled away from its trigger; while it is open, Tab moves
  // between them as if the card sat right after the trigger.
  useLayoutEffect(() => {
    if (!open || !card || !anchorEl) return;
    return bindCardTabFlow(card, () => live.current.anchorEl);
  }, [open, card, anchorEl]);

  return (
    <HoverCardCompoundContext.Provider
      value={{
        props,
        controller: controllerRef.current,
        anchorEl,
        registerAnchor,
        registerCard,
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

  const handle = usePrimitive(hoverCardPrimitive, {
    ...(open === undefined ? {} : { open }),
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
    ...(openDelay === undefined ? {} : { openDelay }),
    ...(closeDelay === undefined ? {} : { closeDelay }),
    label,
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
    ...(schedule === undefined ? {} : { schedule }),
    ...(anchor === undefined ? {} : { anchor }),
    ...(placementProp === undefined ? {} : { placement: placementProp }),
    ...(side === undefined ? {} : { side }),
    ...(align === undefined ? {} : { align }),
    ...(offsetProp === undefined ? {} : { offset: offsetProp }),
    ...(alignOffset === undefined ? {} : { alignOffset }),
    ...(padding === undefined ? {} : { padding }),
    ...(boundary === undefined ? {} : { boundary }),
    ...(arrow === undefined ? {} : { arrow }),
    ...(arrowPadding === undefined ? {} : { arrowPadding }),
    canHover: hoverCapability,
  });

  const api = handle.api;
  useControllerAttach(controller, api);
  const state = handle.state as unknown as HoverCardPartState;

  const containerElement =
    typeof container === "function" ? container() : container;

  return (
    <PortalTargetProvider container={containerElement}>
      {usePart<HoverCardPartState>(
        handle as never,
        "root",
        {
          ...element,
          className,
          style: { ...BASE_STYLE, ...(style ?? {}) },
          ...(ref === undefined ? {} : { ref }),
          children: state.showing ? content : null,
        },
        render as never,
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
