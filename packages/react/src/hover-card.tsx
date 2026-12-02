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
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { hoverCardPrimitive } from "@bevelo/core";
import { joinClassNames, pickDOMAttrs } from "./compound/_helpers";
import { hoverCapability } from "@bevelo/dom";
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
// element, plan W1-11): the portal, the position binding, the presence observer
// and the Escape listener are here, and the phase they observe is reported back
// through `api.setPhase` so the primitive stays the only writer of
// data-starting-style / data-ending-style / inert / hidden.
//
// Two differences from the tooltip are the component's own:
//
// - It is a `role="dialog"` named by `label`, not a tooltip: a preview with a
//   heading and a link needs a landmark.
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
  /** Gap between the anchor and the card, in pixels. `sideOffset` is the same number. */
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
  /** Reported whenever the open value changes. */
  onOpenChange?: ((open: boolean) => void) | undefined;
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
  readonly anchorEl: HTMLElement | null;
  readonly registerAnchor: (el: HTMLElement | null) => void;
}
const HoverCardCompoundContext = createContext<HoverCardCompoundScope | null>(null);

function findHoverPart(node: ReactNode, type: unknown): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(node)) {
    for (const c of node) {
      const hit = findHoverPart(c as ReactNode, type);
      if (hit) return hit;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const el = node as ReactElement<Record<string, unknown>>;
  if (el.type === type) return el;
  if (el.type === Fragment) return findHoverPart(el.props["children"] as ReactNode, type);
  return undefined;
}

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

export function HoverCardContent(_props: ComponentPropsWithoutRef<"div"> & PopupPlacementProps): ReactNode {
  return null;
}
HoverCardContent.displayName = "HoverCardContent";

export function HoverCardArrow(props: ComponentPropsWithoutRef<"div">): ReactElement {
  return <div data-slot="arrow" {...props} />;
}
HoverCardArrow.displayName = "HoverCardArrow";

export function HoverCard(props: HoverCardProps): ReactElement {
  const nodeChildren = props.children as ReactNode;
  const triggerPart = findHoverPart(nodeChildren, HoverCardTrigger);
  const contentPart = findHoverPart(nodeChildren, HoverCardContent);
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const registerAnchor = useCallback((el: HTMLElement | null) => {
    setAnchorEl((prev) => (prev === el ? prev : el));
  }, []);
  const controllerRef = useRef(createHoverCardController());

  useLayoutEffect(() => {
    if (!anchorEl) return;
    const ctrl = controllerRef.current;
    const show = () => ctrl.show();
    const close = () => ctrl.close();
    anchorEl.addEventListener("pointerenter", show);
    anchorEl.addEventListener("pointerleave", close);
    anchorEl.addEventListener("focusin", show);
    anchorEl.addEventListener("focusout", close);
    return () => {
      anchorEl.removeEventListener("pointerenter", show);
      anchorEl.removeEventListener("pointerleave", close);
      anchorEl.removeEventListener("focusin", show);
      anchorEl.removeEventListener("focusout", close);
    };
  }, [anchorEl]);

  if (triggerPart || contentPart) {
    const cProps = contentPart?.props;
    const cSide = cProps?.["side"] as HoverCardProps["side"];
    const cAlign = cProps?.["align"] as HoverCardProps["align"];
    const cSideOffset = cProps?.["sideOffset"];
    return (
      <HoverCardCompoundContext.Provider value={{ anchorEl, registerAnchor }}>
        {triggerPart}
        <HoverCardSurface
          {...props}
          controller={props.controller ?? controllerRef.current}
          anchor={props.anchor ?? (() => anchorEl ?? undefined)}
          className={typeof cProps?.["className"] === "string" ? cProps["className"] : props.className}
          style={(cProps?.["style"] as CSSProperties | undefined) ?? props.style}
          {...(cSide !== undefined ? { side: cSide } : {})}
          {...(cAlign !== undefined ? { align: cAlign } : {})}
          {...(typeof cSideOffset === "number" ? { sideOffset: cSideOffset } : {})}
          {...pickDOMAttrs(cProps)}
          children={(cProps?.["children"] as ReactNode) ?? null}
        />
      </HoverCardCompoundContext.Provider>
    );
  }
  return <HoverCardSurface {...props} />;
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
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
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
    ...(sideOffset === undefined ? {} : { sideOffset }),
    ...(alignOffset === undefined ? {} : { alignOffset }),
    ...(collisionPadding === undefined ? {} : { collisionPadding }),
    ...(collisionBoundary === undefined ? {} : { collisionBoundary }),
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
