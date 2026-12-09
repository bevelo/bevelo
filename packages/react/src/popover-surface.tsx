import type { CSSProperties, PointerEventHandler, ReactNode, Ref } from "react";
import type {
  Child,
  LayerPhase,
  PopupPlacement,
  PopupPlacementProps,
  PositionAnchor,
} from "@bevelo/core";
import { popoverPrimitive } from "@bevelo/core/primitives/popover";
import type { PrimitivePopoverApi, PrimitivePopoverDismissible, PrimitivePopoverFinalFocus, PrimitivePopoverInitialFocus, PrimitivePopoverOutsidePressConsumption } from "@bevelo/core/primitives/popover";
import { hoverCapability } from "@bevelo/dom";
import type { DismissAttemptDetails } from "@bevelo/core";
import type { HoverPopupChangeDetails } from "@bevelo/core/primitives/tooltip";
import { definedProps } from "./compound-helpers";
import { descriptionNodes } from "./describe";
import { descriptionChannel } from "./slot-content";
import { usePart, usePrimitive } from "./headless";
import { useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { PortalTargetProvider } from "./portal-context";
import type { PartElementProps, RenderProp } from "./primitive";

// The element layer under the compound `Popover` in ./popover.
//
// Internal: not exported from any public subpath.
//
// `popoverPrimitive` owns the open value, the disabled veto and the panel's
// attributes; this file owns the element. The split is the same one ./hover-card
// documents, and the reason is the same: the kernel is DOM-free, so
// the portal, the position binding, the presence observer, the dismissals and —
// unlike the hover card — the modal focus trap, the inert page and the scroll
// lock all live here.
//
// The contract:
//
// - A closed panel stays in the layer root as an empty, `hidden` element rather
//   than being removed. Everything observable (role, label, aria-modal,
//   placement, dismissal, focus) exists only while open.
// - An outside press on the anchor is not a dismissal: the press is the host's
//   trigger doing its job, and closing here would make it toggle the panel back
//   open in the same gesture.
// - A disabled veto closes an open panel and refuses open()/toggle(), while
//   close() always works — the primitive is the only writer of `open`, and the
//   adapter only ever asks it to close.
// - `children` is React content: it is rendered into the panel's content slot,
//   which exists even while the panel is closed, so the content keeps its React
//   state across an open/close round trip. A `Child[]` description tree is still
//   converted and rendered after that slot, and only while the panel is showing.
//
// The panel is a dialog even when it is not modal: it holds interactive content,
// and a screen reader has to stop reading the page behind it. `aria-modal` is
// only claimed when `modal` is set. A non-modal panel still takes focus, so a
// keyboard user lands inside the panel it just opened; only a modal one hands
// focus back on close.

/** The panel's part state, as a render function sees it. */
interface PopoverPartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly modal: boolean;
  readonly phase: LayerPhase;
  readonly showing: boolean;
  readonly state: "open" | "closed";
}

export type PopoverProps = PopupPlacementProps & {
  /** The host's value. A present value makes the panel controlled. */
  open?: boolean | undefined;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** Refuses every open the component itself can perform. */
  disabled?: boolean | undefined;
  /** `"trap-focus"` traps focus alone; `true` also makes the page inert and locks scroll. */
  modal?: boolean | "trap-focus" | undefined;
  /** Delay before a hover opens the panel, in milliseconds. */
  openDelay?: number | undefined;
  /** Delay before a hover that left closes the panel, in milliseconds. */
  closeDelay?: number | undefined;
  /** When false, Escape and an outside press are refused and reported instead. */
  dismissible?: PrimitivePopoverDismissible | undefined;
  /** How much of an outside press the panel keeps from the page. */
  consumeOutsidePress?: PrimitivePopoverOutsidePressConsumption | undefined;
  /** Reports a dismissal `dismissible` refused. */
  onDismissAttempt?: ((details: DismissAttemptDetails<string>) => void) | undefined;
  /** What receives focus when the panel opens. */
  initialFocus?: PrimitivePopoverInitialFocus | undefined;
  /** Where focus goes when the panel closes while focus is inside it. */
  finalFocus?: PrimitivePopoverFinalFocus | undefined;
  /** Renders the panel where it is written: no portal and no positioning. */
  inline?: boolean | undefined;
  /** Keeps the closed panel in the document, preserving its content state. Defaults to true. */
  keepMounted?: boolean | undefined;
  /** Receives `show()`, `hide()` and `cancel()` while the panel is mounted. */
  controller?: Controller<PrimitivePopoverApi> | undefined;
  /** Preferred side; flips when there is no room. `side`/`align` compose into this. */
  placement?: PopupPlacement | undefined;
  /** Gap between the anchor and the panel, in pixels. */
  offset?: PopupPlacementProps["offset"] | undefined;
  /** Accessible name for the panel. */
  label?: string | undefined;
  /** The anchor element or rectangle object; read again on every reposition. */
  anchor?: PositionAnchor | undefined;
  /**
   * Distance kept between the arrow and the panel's corners when the arrow
   * would otherwise point outside the panel.
   */
  arrowPadding?: number | undefined;
  /**
   * The element the panel portals into. Defaults to the document body; supply
   * one to render inside a shadow root, an iframe or a stacking context.
   */
  container?: HTMLElement | DocumentFragment | (() => HTMLElement | DocumentFragment | undefined) | undefined;
  /** The arrow element, positioned along the panel's anchor-facing edge. */
  arrow?: (() => HTMLElement | undefined) | undefined;
  /**
   * React content, rendered in the panel's content slot — which exists even
   * while the panel is closed, so the content keeps its React state across an
   * open/close round trip. A `Child[]` description tree converts too.
   */
  children?: ReactNode | readonly Child[] | undefined;
  /** Reported whenever the open value changes, with the reason when the gesture is known. */
  onOpenChange?: ((open: boolean, details?: HoverPopupChangeDetails) => void) | undefined;
  /** Reports that the panel finished opening or closing, after any animation. */
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PopoverPartState>, PopoverPartState> | undefined;
  onPointerEnter?: PointerEventHandler<HTMLElement> | undefined;
  onPointerLeave?: PointerEventHandler<HTMLElement> | undefined;
  /** The portalled panel element. */
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** Where the panel sits before the engine places it. */
const BASE_STYLE: CSSProperties = { position: "fixed", left: "0", top: "0" };

export function Popover(props: PopoverProps): ReactNode {
  const {
    open,
    defaultOpen,
    disabled = false,
    modal = false,
    openDelay,
    closeDelay,
    dismissible,
    consumeOutsidePress,
    onDismissAttempt,
    initialFocus,
    finalFocus,
    inline,
    keepMounted = true,
    controller,
    placement: placementProp,
    offset: offsetProp,
    side,
    align,
    alignOffset,
    padding,
    boundary,
    label = "",
    anchor,
    arrow,
    arrowPadding,
    container,
    children,
    onOpenChange,
    onOpenChangeComplete,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const description = descriptionChannel(children);

  const handle = usePrimitive(popoverPrimitive, definedProps({
    open,
    defaultOpen,
    disabled,
    modal,
    openDelay,
    closeDelay,
    dismissible,
    consumeOutsidePress,
    onDismissAttempt,
    initialFocus,
    finalFocus,
    inline,
    canHover: hoverCapability,
    placement: placementProp,
    side,
    align,
    offset: offsetProp,
    alignOffset,
    padding,
    boundary,
    arrow,
    arrowPadding,
    label,
    anchor,
    onOpenChange,
    onOpenChangeComplete,
  }));

  useControllerAttach(controller, handle.api);
  const state = handle.state as unknown as PopoverPartState;

  const containerElement =
    typeof container === "function" ? container() : container;

  const part = usePart<PopoverPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style: inline === true ? style : { ...BASE_STYLE, ...(style ?? {}) },
      ...(ref === undefined ? {} : { ref }),
      children: [
        // The content slot exists in both states, so React content keeps its
        // state across a close/open round trip. The description channel renders
        // after it, and only while the panel is showing.
        <div key="content" data-slot="content">
          {description === undefined ? (children as ReactNode) : null}
        </div>,
        state.showing && description !== undefined
          ? descriptionNodes(description)
          : null,
        // The panel's closing slot: it renders in both states.
        <div key="panel" data-slot="panel-content" />,
      ],
    },
    render as never,
    { portal: inline !== true, portalTarget: containerElement },
  );

  if (!keepMounted && !state.showing) {
    return null;
  }

  return (
    <PortalTargetProvider container={containerElement}>
      {part}
    </PortalTargetProvider>
  );
}

Popover.displayName = "Popover";
