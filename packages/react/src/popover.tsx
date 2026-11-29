/**
 * @stable
 */
import type { CSSProperties, ReactNode, Ref } from "react";
import type {
  Child,
  LayerPhase,
  Placement,
  PopupPlacementProps,
} from "@ui-kit/core";
import { popoverPrimitive } from "@ui-kit/core/primitives/popover";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import { PortalTargetProvider } from "./portal-context";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path for the data-driven popover.
//
// `popoverPrimitive` owns the open value, the disabled veto and the panel's
// attributes; this file owns the element. The split is the same one ./hover-card
// documents, and the reason is the same: the kernel is DOM-free (plan W1-11), so
// the portal, the position binding, the presence observer, the dismissals and —
// unlike the hover card — the modal focus trap, the inert page and the scroll
// lock all live here.
//
// The contract the view-based component had, kept exactly:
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
// only claimed when `modal` is set. A non-modal panel still takes focus (the
// view-based component did, so a keyboard user lands inside the panel it just
// opened); only a modal one hands focus back on close.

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
  /** Whether the page behind is inert and focus is trapped while open. */
  modal?: boolean | undefined;
  /** Preferred side; flips when there is no room. `side`/`align` compose into this. */
  placement?: Placement | undefined;
  /** Gap between the anchor and the panel, in pixels. `sideOffset` is the same number. */
  offset?: number | undefined;
  /** Accessible name for the panel. */
  label?: string | undefined;
  /** The anchor element; read again on every reposition. */
  anchor?: (() => Element | undefined) | undefined;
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
  /** Reported whenever the open value changes. */
  onOpenChange?: ((open: boolean) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PopoverPartState>, PopoverPartState> | undefined;
  /** The portalled panel element. */
  ref?: Ref<HTMLElement> | undefined;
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
  return typeof value === "object" && "tag" in (value as Record<string, unknown>);
}

/** The description channel as a list, when the children are one. */
function descriptionChannel(
  children: ReactNode | readonly Child[] | undefined,
): readonly Child[] | undefined {
  if (children === undefined || children === null || children === false) {
    return undefined;
  }
  if (!isDescriptionShaped(children)) {
    return undefined;
  }
  return Array.isArray(children) ? (children as readonly Child[]) : [children as Child];
}

/** Where the panel sits before the engine writes a transform. */
const BASE_STYLE: CSSProperties = { position: "fixed", left: "0", top: "0" };

export function Popover(props: PopoverProps): ReactNode {
  const {
    open,
    defaultOpen,
    disabled = false,
    modal = false,
    placement: placementProp,
    offset: offsetProp,
    side,
    align,
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
    label = "",
    anchor,
    arrow,
    arrowPadding,
    container,
    children,
    onOpenChange,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const description = descriptionChannel(children);

  const handle = usePrimitive(popoverPrimitive, {
    ...(open === undefined ? {} : { open }),
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
    disabled,
    modal,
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
    label,
    // The kernel has no children, and a wrapped array would be a new identity
    // every render: the content is the adapter's.
    ...(anchor === undefined ? {} : { anchor }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
  });

  const state = handle.state as unknown as PopoverPartState;

  const containerElement =
    typeof container === "function" ? container() : container;

  return (
    <PortalTargetProvider container={containerElement}>
      {usePart<PopoverPartState>(
        handle as never,
        "root",
        {
          ...element,
          className,
          style: { ...BASE_STYLE, ...(style ?? {}) },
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
            // The panel's closing slot: it renders in both states, exactly as the
            // view-based component's did.
            <div key="panel" data-slot="panel-content" />,
          ],
        },
        render as never,
        { portal: true, portalTarget: containerElement },
      )}
    </PortalTargetProvider>
  );
}

Popover.displayName = "Popover";
