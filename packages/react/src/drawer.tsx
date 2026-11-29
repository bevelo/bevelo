/**
 * @stable
 */
// The React adapter for the drawer primitive.
//
// `drawerPrimitive` owns the open value, the reasons, the panel/title/description
// attributes, the side, the inline size and the follow offset of a swipe; React
// owns every element. Markup is the view-based component's:
//
//   div[role=dialog][data-slot=drawer-content]   (portalled into the layer root)
//     > div[data-dialog-backdrop]                (portalled, modal only)
//     + button[data-part=handle]                 (when swiping is allowed)
//     + div[data-slot=content]                   (host content)
//     + div[data-slot=panel-content]
//     + h2[data-part=title]
//     + p[data-part=description]
//     + button[data-part=close]
//
// What stays here, because the kernel has no element (plan W1-11):
//
// - the portal. `usePart`'s `portal` flag renders the panel and the backdrop
//   under `layerRoot()` once the client render runs, and the backdrop is kept
//   before the panel in document order (layer stacking is document order).
// - the layer behaviours: `pushLayer` makes the page inert and locks scroll while
//   the panel is modal, `bindDismissals` turns Escape and outside presses into
//   `api.dismiss`, `trapFocus` keeps Tab inside, and `rememberFocus` hands focus
//   back to the opener on close. All of them are bound on open and released on
//   close, so a closed drawer neither swallows presses nor holds focus.
// - the pointer capture the drag needs. The primitive's own listeners do the
//   math; the capture is a DOM call on the panel, so it is bound here and chained
//   after the primitive's pointerdown.
// - the presence observer. It reports the entry/exit phase through
//   `api.setPhase` / `api.setBackdropPhase`, so `data-starting-style`,
//   `data-ending-style`, `inert` and the deferred `hidden` are still the
//   primitive's attributes.
// - `children` is React content when it is nodes and the description channel when
//   it is a `Child[]`; React nodes live in the content slot, descriptions render
//   after the chrome, exactly as the view-based adapter arranged them.
//
// `SheetDrawer` is the sheet family's reading of the same surface; it is defined
// in ./sheet and re-exported here because a host picks one by what it needs.
import { Fragment, createElement } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { Child, LayerPhase } from "@ui-kit/core";
import { drawerPrimitive } from "@ui-kit/core/primitives/drawer";
import type {
  PrimitiveDrawerDismissReason,
  PrimitiveDrawerSide,
} from "@ui-kit/core/primitives/drawer";
import type { SheetDetent } from "@ui-kit/core/foundation/popups";
import { descriptionNodes } from "./describe";
import { Sheet } from "./sheet";
import type { SheetProps } from "./sheet";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

/** The panel's part state, as a render function sees it. */
interface DrawerPartState {
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly phase: LayerPhase;
  readonly side: PrimitiveDrawerSide;
  readonly size: number;
  readonly dragging: boolean;
  readonly dragOffset: number;
}

export type DrawerProps = {
  /** The host's value. A present value makes the drawer controlled. */
  open?: boolean | undefined;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** Modal drawers make the page inert, lock scroll and trap focus. */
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
  /** React content for the content slot, or the description channel. */
  children?: ReactNode | readonly Child[] | undefined;
  /** Reports every request, widened with the reason a swipe adds. */
  onOpenChange?: ((open: boolean, reason: PrimitiveDrawerDismissReason) => void) | undefined;
  /** The viewport edge the drawer is anchored to. */
  side?: PrimitiveDrawerSide | undefined;
  /** Length in px; 0 leaves it to the stylesheet. */
  size?: number | undefined;
  /** Whether a drag toward the anchored edge may dismiss the drawer. */
  swipeToDismiss?: boolean | undefined;
  /** The grabber's accessible name. */
  handleLabel?: string | undefined;
  /** The close button's accessible name. */
  closeLabel?: string | undefined;
  /** How far, in px, a release must have travelled toward the edge to dismiss. */
  dismissThreshold?: number | undefined;
  /** The reduced-motion answer; omitted, the platform's media query decides. */
  reducedMotion?: boolean | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<DrawerPartState>, DrawerPartState> | undefined;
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

export function Drawer(props: DrawerProps): ReactNode {
  const {
    open,
    defaultOpen,
    modal = true,
    dismissible = true,
    initialFocus = "first",
    label = "Drawer",
    id,
    description = "",
    children,
    onOpenChange,
    side = "right",
    size = 0,
    swipeToDismiss = true,
    handleLabel = "Drag to close",
    closeLabel = "Close",
    dismissThreshold,
    reducedMotion,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const descriptionChildren = descriptionChannel(children);

  const handle = usePrimitive(drawerPrimitive, {
    ...(open === undefined ? {} : { open }),
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
    modal,
    dismissible,
    initialFocus,
    label,
    ...(id === undefined ? {} : { id }),
    description,
    side,
    size,
    swipeToDismiss,
    handleLabel,
    closeLabel,
    ...(dismissThreshold === undefined ? {} : { dismissThreshold }),
    ...(reducedMotion === undefined ? {} : { reducedMotion }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
  });

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, and a part the options exclude renders null.
  const backdropPart = usePart(handle as never, "backdrop", {}, undefined, {
    portal: true,
  });
  const content = usePart(handle as never, "content", {
    children: descriptionChildren === undefined ? (children as ReactNode) : null,
  });
  const panelContent = usePart(handle as never, "panel-content", {});
  const title = usePart(handle as never, "title", { children: label });
  const descriptionPart = usePart(handle as never, "description", { children: description });
  const grabber = usePart(handle as never, "handle", {});
  const close = usePart(handle as never, "close", { children: "\u00d7" });

  const panel = usePart<DrawerPartState>(
    handle as never,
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
        content,
        panelContent,
        title,
        descriptionPart,
        // Description children render after the chrome, as the view-based
        // component arranged them; React content already lives in the slot.
        descriptionChildren === undefined ? null : descriptionNodes(descriptionChildren),
        close,
      ),
    },
    render as never,
    { portal: true },
  );

  return createElement(Fragment, null, backdropPart, panel);
}

Drawer.displayName = "Drawer";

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

// The reason a drawer or a sheet closed, widened with the gesture that is its own.
export type { SheetDismissReason } from "./sheet";

export { DrawerRoot, DrawerHandle, DrawerClose } from "./drawer-parts";
export type { DrawerRootProps } from "./drawer-parts";
