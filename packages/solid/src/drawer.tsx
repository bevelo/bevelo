// The Solid adapter for the drawer primitive.
//
// `drawerPrimitive` owns the open value, the reasons, the panel/title/description
// attributes, the side, the inline size and the follow offset of a swipe; Solid
// owns every element. Markup is the view-based component's:
//
//   div[role=dialog][data-slot=drawer-content]   (portalled into the layer root)
//     > div[data-dialog-backdrop]                (portalled, modal only)
//     + button[data-part=handle]                 (when swiping is allowed)
//     + div[data-slot=content]
//     + div[data-slot=panel-content]
//     + h2[data-part=title]
//     + p[data-part=description]
//     + button[data-part=close]
//
// What stays here, because the kernel has no element (plan W1-11):
//
// - the portal. `usePart`'s `portal` flag renders the panel and the backdrop
//   under `layerRoot()`; the backdrop is kept before the panel in document order
//   because layer stacking is document order.
// - the layer behaviours: `pushLayer` makes the page inert and locks scroll while
//   the panel is modal, `bindDismissals` turns Escape and outside presses into
//   `api.dismiss`, `trapFocus` keeps Tab inside, and `rememberFocus` hands focus
//   back to the opener on close.
// - the pointer capture the drag needs. The primitive's own listeners do the
//   math; the capture is a DOM call on the panel, so it is bound here and chained
//   after the primitive's pointerdown.
// - the presence observer, which reports the entry/exit phase through
//   `api.setPhase` / `api.setBackdropPhase`.
// - `children` is JSX when it is nodes and the description channel when it is a
//   `Child[]`; JSX lives in the content slot, descriptions render after the
//   chrome, exactly as the view-based adapter arranged them.
//
// @stable — follows semver.

import { createMemo } from "solid-js";
import type { JSX } from "solid-js";
import type { Child, LayerPhase } from "@ui-kit/core";
import { drawerPrimitive } from "@ui-kit/core/primitives/drawer";
import type {
  PrimitiveDrawerApi,
  PrimitiveDrawerDismissReason,
  PrimitiveDrawerSide,
} from "@ui-kit/core/primitives/drawer";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes, hostProps } from "./headless-props";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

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
  /** JSX content for the content slot, or the description channel. */
  children?: JSX.Element | readonly Child[] | undefined;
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
  class?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: HeadlessPartRender<DrawerPartState> | undefined;
  /** The panel element. */
  ref?: HTMLElement | ((element: HTMLElement) => void) | undefined;
  /** Receives the component's api (`open`, `close`, `dismiss`, ...) while mounted. */
  controller?: Controller<PrimitiveDrawerApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The names the wrapper owns; everything else reaches the panel element. */
const OWNED = [
  "open",
  "defaultOpen",
  "modal",
  "dismissible",
  "initialFocus",
  "label",
  "id",
  "description",
  "onOpenChange",
  "side",
  "size",
  "swipeToDismiss",
  "handleLabel",
  "closeLabel",
  "dismissThreshold",
  "reducedMotion",
  "render",
  "ref",
  "controller",
  "style",
] as const;

/** Whether this value is the description channel rather than JSX. */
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
  children: JSX.Element | readonly Child[] | undefined,
): readonly Child[] | undefined {
  if (children === undefined || children === null || children === false) {
    return undefined;
  }
  if (!isDescriptionShaped(children)) {
    return undefined;
  }
  return Array.isArray(children) ? (children as readonly Child[]) : [children as Child];
}

/** A CSS property name as it is written in a style string. */
function kebab(name: string): string {
  if (name.startsWith("--")) {
    return name;
  }
  const dashed = name.replace(/[A-Z]/gu, (letter) => "-" + letter.toLowerCase());
  return dashed.startsWith("ms-") ? "-" + dashed : dashed;
}

/**
 * The panel's style: the primitive's size/extent and the host's own declarations.
 *
 * Solid's prop merger replaces a string `style` with an object rather than
 * merging the two, and the primitive's size is a string attribute. Composing the
 * two here keeps a host's `style` from dropping the panel's width/height (or its
 * drag transform), which is exactly the bug React's object-shaped translation
 * avoids.
 */
function mergedStyle(
  primitiveStyle: unknown,
  host: JSX.CSSProperties | string | undefined,
): string | undefined {
  const base = typeof primitiveStyle === "string" ? primitiveStyle : "";
  if (host === undefined) {
    return base === "" ? undefined : base;
  }
  const extra =
    typeof host === "string"
      ? host
      : Object.entries(host)
          .filter(([, value]) => value !== undefined && value !== null && value !== false)
          .map(([name, value]) => `${kebab(name)}: ${String(value)}`)
          .join("; ");
  if (extra === "") {
    return base === "" ? undefined : base;
  }
  return base === "" ? extra : `${base}; ${extra}`;
}

export function Drawer(props: DrawerProps): JSX.Element {
  const handle = usePrimitive(
    drawerPrimitive,
    () => ({
      ...(props.open === undefined ? {} : { open: props.open }),
      ...(props.defaultOpen === undefined ? {} : { defaultOpen: props.defaultOpen }),
      modal: props.modal ?? true,
      dismissible: props.dismissible ?? true,
      initialFocus: props.initialFocus ?? "first",
      label: props.label ?? "Drawer",
      ...(props.id === undefined ? {} : { id: props.id }),
      description: props.description ?? "",
      side: props.side ?? "right",
      size: props.size ?? 0,
      swipeToDismiss: props.swipeToDismiss ?? true,
      handleLabel: props.handleLabel ?? "Drag to close",
      closeLabel: props.closeLabel ?? "Close",
      ...(props.dismissThreshold === undefined ? {} : { dismissThreshold: props.dismissThreshold }),
      ...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion }),
      ...(props.onOpenChange === undefined ? {} : { onOpenChange: props.onOpenChange }),
    }),
  );

  const api = handle.api;
  useControllerAttach(props.controller, api);

  const children = createMemo(() => props.children);
  const descriptions = createMemo(() => descriptionChannel(children()));

  const backdropPart = usePart(
    handle,
    "backdrop",
    () => ({}),
    undefined,
    { portal: true },
  );
  const content = usePart(handle, "content", () => ({
    children: descriptions() === undefined ? (children() as JSX.Element) : null,
  }));
  const panelContent = usePart(handle, "panel-content", () => ({}));
  const title = usePart(handle, "title", () => ({ children: props.label ?? "Drawer" }));
  const description = usePart(handle, "description", () => ({
    children: props.description ?? "",
  }));
  const grabber = usePart(handle, "handle", () => ({}));
  const close = usePart(handle, "close", () => ({ children: "\u00d7" }));

  const root = usePart<DrawerPartState>(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      style: mergedStyle(handle.part("root")?.attrs["style"], props.style),
      ...(props.ref === undefined ? {} : { ref: props.ref }),
      children: (
        <>
          {grabber}
          {content}
          {panelContent}
          {title}
          {description}
          {descriptions() === undefined ? null : descriptionNodes(descriptions() ?? [])}
          {close}
        </>
      ),
    }),
    props.render,
    { portal: true },
  );

  return (
    <>
      {backdropPart}
      {root}
    </>
  );
}

/** A controller for a `Drawer`: its api, once the panel is mounted. */
export function createDrawerController(): Controller<PrimitiveDrawerApi> {
  return createController<PrimitiveDrawerApi>();
}
