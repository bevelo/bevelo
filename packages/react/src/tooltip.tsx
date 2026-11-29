/**
 * @stable
 */
import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { tooltipPrimitive } from "@ui-kit/core";
import { hoverCapability } from "@ui-kit/dom";
import type {
  Child,
  LayerPhase,
  Placement,
  PopupPlacementProps,
  PrimitiveTooltipApi,
  Schedule,
} from "@ui-kit/core";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { PortalTargetProvider } from "./portal-context";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path for the data-driven tooltip (the compound surface in
// ./compound/tooltip wraps it).
//
// `tooltipPrimitive` owns the state, the two delays, the hover gate, the burst of
// attributes and the Escape-independent dismissal contract; this file owns every
// element. Four things are worth naming:
//
// - **The bubble is portalled** into core's layer root, which is where the
//   view-based component's `portal: true` put it. A server render (and the pass
//   React hydrates with) cannot portal, so the bubble renders in place there and
//   moves once the client render runs — the adapter's own rule.
//
// - **Positioning, presence and dismissal are DOM work**, so they live here: the
//   kernel has no element (plan W1-11). `positionElement` writes the transform
//   and `data-placement`; `bindLayerPresence` observes the close and reports the
//   phase back through `api.setPhase`, which is what renders
//   `data-starting-style`/`data-ending-style`/`inert` and defers `hidden`; and
//   `bindDismissals` is where Escape becomes `api.close()`. Outside presses are
//   declined: the press belongs to whatever the user aimed at.
//
// - **The ref is the bubble element, and the imperative half is a controller.**
//   `ref` receives the bubble and nothing else. `show()` and `hide()` are reached
//   through the `controller` prop (see `createTooltipController`), because they
//   are gestures with a delay, not state a prop can set.
//
// - **`children` has two channels, as it always had.** Text, numbers and
//   `Child[]` descriptions are the description channel and render after the
//   content slot; the label is the fallback when that channel is empty (so a
//   host that passes JSX *and* a label gets both, as the view-based component
//   rendered them). React content is portalled into the `content` slot, which is
//   always present so the target exists before the bubble ever opens.

/**
 * The root part's state, as a render function sees it. Not exported: the
 * package's public surface for this subpath is `Tooltip` and `TooltipProps`, as
 * it was before the migration (./switch.tsx keeps its part state internal for
 * the same reason).
 */
interface TooltipPartState {
  readonly open: boolean;
  readonly phase: LayerPhase;
  readonly state: "open" | "closed";
}

export type TooltipProps = PopupPlacementProps & {
  /** The text the tooltip shows and announces. */
  label?: string | undefined;
  /** The rich form of `label`: descriptions, or React content for the slot. */
  children?: ReactNode | readonly Child[] | undefined;
  /** The host's value. A present value makes the tooltip controlled. */
  open?: boolean | undefined;
  /** What is shown when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** How long show() waits before opening, in milliseconds. */
  delayDuration?: number | undefined;
  /** How long hide() waits before closing, in milliseconds. */
  closeDelay?: number | undefined;
  /** The anchor element; read again on every reposition. */
  anchor?: (() => Element | undefined) | undefined;
  /** Preferred side; flips when there is no room. `side`/`align` compose into this. */
  placement?: Placement | undefined;
  /** Gap between the anchor and the bubble, in pixels. `sideOffset` is the same number. */
  offset?: number | undefined;
  /**
   * Distance kept between the arrow and the bubble's corners when the arrow
   * would otherwise point outside the bubble.
   */
  arrowPadding?: number | undefined;
  /**
   * The element the bubble portals into. Defaults to the document body; supply
   * one to render inside a shadow root, an iframe or a stacking context.
   */
  container?: HTMLElement | DocumentFragment | (() => HTMLElement | DocumentFragment | undefined) | undefined;
  /** The arrow element, positioned along the bubble's anchor-facing edge. */
  arrow?: (() => HTMLElement | undefined) | undefined;
  /** The bubble's id, for aria-describedby. Generated when empty. */
  id?: string | undefined;
  /** Reported whenever the open value changes. */
  onOpenChange?: ((open: boolean) => void) | undefined;
  /** The clock the delays run on. Defaults to setTimeout. */
  schedule?: Schedule | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the bubble's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<TooltipPartState>, TooltipPartState> | undefined;
  /** Receives the bubble element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives `show()` and `hide()` while the tooltip is mounted. */
  controller?: Controller<PrimitiveTooltipApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** Whether this value is the description channel rather than React content. */
function isDescriptionShaped(value: unknown): boolean {
  if (value === null || value === undefined || typeof value === "boolean") {
    return true;
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every(isDescriptionShaped);
  }
  // A React element is an object with a `type`, a description with a `tag`.
  return typeof value === "object" && "tag" in (value as Record<string, unknown>);
}

/** The description channel as a list, when the children are one. */
function descriptionChannel(children: ReactNode | readonly Child[] | undefined): readonly Child[] | undefined {
  if (children === undefined || children === null || children === false) {
    return undefined;
  }
  if (!isDescriptionShaped(children)) {
    return undefined;
  }
  return Array.isArray(children) ? (children as readonly Child[]) : [children as Child];
}

/** Where the bubble sits before the engine writes a transform. */
const BASE_STYLE: CSSProperties = { position: "fixed", left: "0", top: "0" };

export function Tooltip(props: TooltipProps): ReactNode {
  const {
    label = "",
    children,
    open,
    defaultOpen,
    delayDuration,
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
    arrow,
    arrowPadding,
    container,
    id,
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
  const hasDescription = description !== undefined && description.length > 0;
  const content = description === undefined ? (children as ReactNode) : undefined;

  // `children` is deliberately not an option: the kernel renders no content, and
  // a freshly wrapped array would be a new identity on every render, which the
  // kernel would report as an option change (an endless re-render). The wrapper
  // owns the bubble's children; the primitive's `children` entry exists so a
  // composition root does not write the prop onto the element.
  const handle = usePrimitive(tooltipPrimitive, {
    label,
    ...(open === undefined ? {} : { open }),
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
    ...(delayDuration === undefined ? {} : { delayDuration }),
    ...(closeDelay === undefined ? {} : { closeDelay }),
    ...(id === undefined ? {} : { id }),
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

  // The content slot is always rendered, even while the bubble is hidden, so a
  // portal target exists before the tooltip ever opens.
  const slot = usePart<Record<string, unknown>>(handle as never, "content", {
    children: content,
  });

  // The description channel renders after the slot; the label is its fallback.
  // Both can be present at once, which is what the view-based component did.
  const text = hasDescription
    ? descriptionNodes(description)
    : label === ""
      ? null
      : label;

  const containerElement =
    typeof container === "function" ? container() : container;

  return (
    <PortalTargetProvider container={containerElement}>
      {usePart<TooltipPartState>(
        handle as never,
        "root",
        {
          ...element,
          className,
          style: { ...BASE_STYLE, ...(style ?? {}) },
          ...(ref === undefined ? {} : { ref }),
          children: createElement(Fragment, null, slot, text),
        },
        render as never,
        { portal: true, portalTarget: containerElement },
      )}
    </PortalTargetProvider>
  );
}

Tooltip.displayName = "Tooltip";

/** A controller for a `Tooltip`: its `show()` and `hide()`, once it is mounted. */
export function createTooltipController(): Controller<PrimitiveTooltipApi> {
  return createController<PrimitiveTooltipApi>();
}
