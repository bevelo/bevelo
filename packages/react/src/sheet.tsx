// The React adapter for the sheet primitive.
//
// `sheetPrimitive` owns the open value, the reasons, the panel/title/description
// attributes, the detents, the live extent, the drag decision and the release;
// React owns every element. Markup:
//
//   div[role=dialog][data-slot=sheet-content]  (portalled into the layer root)
//     > div[data-dialog-backdrop]              (portalled, modal only)
//     + button[data-part=handle]               (the grabber, when movable)
//     + div[data-part=body] > div[data-slot=content] + host children
//     + div[data-slot=panel-content]
//     + h2[data-part=title]
//     + p[data-part=description]
//     + button[data-part=close]
//
// What stays here, because the kernel has no element:
//
// - the measurements. `api.measure({container, content})` runs once per open,
//   with the viewport's extent along the sheet's axis and the panel's own
//   `scrollHeight` before any inline size exists.
// - the scroll body accessor. The primitive asks which element under the pointer
//   is the body region, and writes `scrollTop` through it; the element itself is
//   this adapter's.
// - the layer, the focus trap and hand-back, the dismissals, the presence
//   observer, the portal and the pointer capture — the same block ./drawer
//   documents, for the same reason.
//
// `children` is React content when it is nodes (rendered in the content slot,
// inside the body region, so a kit component lives in the frame that owns the
// scroll) and the description channel when it is a `Child[]`; descriptions render
// in the body after the slot.
//
// @stable — follows semver.

import { Fragment, createElement } from "react";
import { definedProps } from "./compound-helpers";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { Child, LayerPhase } from "@bevelo/core";
import type { SheetDetent, SheetDirection } from "@bevelo/core/foundation/popups";
import { sheetPrimitive } from "@bevelo/core/primitives/sheet";
import type { PrimitiveSheetDismissReason } from "@bevelo/core/primitives/sheet";
import { descriptionNodes } from "./describe";
import { descriptionChannel } from "./slot-content";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

/** The panel's part state, as a render function sees it. */
interface SheetPartState {
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly phase: LayerPhase;
  readonly side: SheetDirection;
  readonly detent: string | undefined;
  readonly dragging: boolean;
  readonly extent: number;
}

export type SheetProps = {
  /** The host's value. A present value makes the sheet controlled. */
  open?: boolean | undefined;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** Modal sheets make the page inert, lock scroll and trap focus. */
  modal?: boolean | undefined;
  /** When false, Escape and outside presses are deferred, not handled. */
  dismissible?: boolean | undefined;
  /** What receives focus when the panel opens. */
  initialFocus?: "first" | "panel" | "none" | undefined;
  /** The panel's name, rendered as its heading. */
  label?: string | undefined;
  /** The panel's id, and the prefix its title/description ids derive from. */
  id?: string | undefined;
  /** Supporting text rendered inside the panel and wired to aria-describedby. */
  description?: string | undefined;
  /** React content for the content slot inside the body, or the description channel. */
  children?: ReactNode | readonly Child[] | undefined;
  /** Reports every request, widened with the reason a drag adds. */
  onOpenChange?: ((open: boolean, reason: PrimitiveSheetDismissReason) => void) | undefined;
  /** Every close, with its reason, and nothing else: the narrowed report. */
  onDismiss?: ((reason: PrimitiveSheetDismissReason) => void) | undefined;
  /** The edge the sheet comes from. Physical, like the foundation's. */
  side?: SheetDirection | undefined;
  /** Where it can rest: a fraction up to 1, px above it, or "content". */
  detents?: readonly SheetDetent[] | undefined;
  /** The index in `detents` the sheet opens on. */
  defaultDetent?: number | undefined;
  /** Reports the place it settled on, with the value the host wrote. */
  onDetentChange?: ((index: number, detent: SheetDetent) => void) | undefined;
  /** Travel, px past the lowest place, that a release has to cover. */
  dismissDistance?: number | undefined;
  /** Speed, px/ms, that turns a release into a flick. */
  flickVelocity?: number | undefined;
  /** Whether a pull away from closing grows the sheet before its body scrolls. */
  expandOnScroll?: boolean | undefined;
  /** The grabber's accessible name. */
  handleLabel?: string | undefined;
  /** The close button's accessible name. */
  closeLabel?: string | undefined;
  /** The reduced-motion answer; omitted, the platform's media query decides. */
  reducedMotion?: boolean | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<SheetPartState>, SheetPartState> | undefined;
  /** The portalled panel element. */
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

export function Sheet(props: SheetProps): ReactNode {
  const {
    open,
    defaultOpen,
    modal = true,
    dismissible = true,
    initialFocus = "first",
    label = "Sheet",
    id,
    description = "",
    children,
    onOpenChange,
    onDismiss,
    side = "bottom",
    detents,
    defaultDetent = 0,
    onDetentChange,
    dismissDistance,
    flickVelocity,
    expandOnScroll = true,
    handleLabel = "Drag to close",
    closeLabel = "Close",
    reducedMotion,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const descriptionChildren = descriptionChannel(children);

  const handle = usePrimitive(sheetPrimitive, definedProps({
    open,
    defaultOpen,
    modal,
    dismissible,
    initialFocus,
    label,
    id,
    description,
    side,
    detents,
    defaultDetent,
    onDetentChange,
    dismissDistance,
    flickVelocity,
    expandOnScroll,
    handleLabel,
    closeLabel,
    reducedMotion,
    onOpenChange,
    onDismiss,
  }));

  const backdropPart = usePart(handle, "backdrop", {}, undefined, {
    portal: true,
  });
  const content = usePart(handle, "content", {
    children: descriptionChildren === undefined ? (children as ReactNode) : null,
  });
  const body = usePart(handle, "body", {
    children: createElement(
      Fragment,
      null,
      content,
      // Description children live inside the body region, after the slot.
      descriptionChildren === undefined ? null : descriptionNodes(descriptionChildren),
    ),
  });
  const panelContent = usePart(handle, "panel-content", {});
  const title = usePart(handle, "title", { children: label });
  const descriptionPart = usePart(handle, "description", { children: description });
  const grabber = usePart(handle, "handle", {});
  const close = usePart(handle, "close", { children: "\u00d7" });

  const panel = usePart<SheetPartState>(
    handle,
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
        body,
        panelContent,
        title,
        descriptionPart,
        close,
      ),
    },
    render,
    { portal: true },
  );

  return createElement(Fragment, null, backdropPart, panel);
}

Sheet.displayName = "Sheet";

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

// The reason a sheet closed, widened with the gesture that is its own.
export type { PrimitiveSheetDismissReason as SheetDismissReason } from "@bevelo/core/primitives/sheet";

