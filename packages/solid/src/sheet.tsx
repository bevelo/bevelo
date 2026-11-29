// The Solid adapter for the sheet primitive.
//
// `sheetPrimitive` owns the open value, the reasons, the panel/title/description
// attributes, the detents, the live extent, the drag decision and the release;
// Solid owns every element. Markup is the view-based component's:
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
// What stays here, because the kernel has no element (plan W1-11):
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
// `children` is JSX when it is nodes (rendered in the content slot, inside the
// body region, so a kit component lives in the frame that owns the scroll) and
// the description channel when it is a `Child[]`; descriptions render in the body
// after the slot, as the view-based component arranged them.
//
// @experimental — the core foundation behind it is new; the shape may change in
// any minor release.

import {
  createMemo,
  splitProps,
} from "solid-js";
import type { JSX } from "solid-js";
import type { Child, LayerPhase } from "@ui-kit/core";
import type { SheetDetent, SheetDirection } from "@ui-kit/core/foundation/popups";
import { sheetPrimitive } from "@ui-kit/core/primitives/sheet";
import type {
  PrimitiveSheetApi,
  PrimitiveSheetDismissReason,
} from "@ui-kit/core/primitives/sheet";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes, hostProps } from "./headless-props";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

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
  /** JSX content for the content slot inside the body, or the description channel. */
  children?: JSX.Element | readonly Child[] | undefined;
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
  class?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: HeadlessPartRender<SheetPartState> | undefined;
  /** The panel element. */
  ref?: HTMLElement | ((element: HTMLElement) => void) | undefined;
  /** Receives the component's api (`open`, `close`, `dismiss`, ...) while mounted. */
  controller?: Controller<PrimitiveSheetApi> | undefined;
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
  "onDismiss",
  "side",
  "detents",
  "defaultDetent",
  "onDetentChange",
  "dismissDistance",
  "flickVelocity",
  "expandOnScroll",
  "handleLabel",
  "closeLabel",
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

export function Sheet(props: SheetProps): JSX.Element {
  const handle = usePrimitive(
    sheetPrimitive,
    () => ({
      ...(props.open === undefined ? {} : { open: props.open }),
      ...(props.defaultOpen === undefined ? {} : { defaultOpen: props.defaultOpen }),
      modal: props.modal ?? true,
      dismissible: props.dismissible ?? true,
      initialFocus: props.initialFocus ?? "first",
      label: props.label ?? "Sheet",
      ...(props.id === undefined ? {} : { id: props.id }),
      description: props.description ?? "",
      side: props.side ?? "bottom",
      ...(props.detents === undefined ? {} : { detents: props.detents }),
      defaultDetent: props.defaultDetent ?? 0,
      ...(props.onDetentChange === undefined ? {} : { onDetentChange: props.onDetentChange }),
      ...(props.dismissDistance === undefined ? {} : { dismissDistance: props.dismissDistance }),
      ...(props.flickVelocity === undefined ? {} : { flickVelocity: props.flickVelocity }),
      expandOnScroll: props.expandOnScroll ?? true,
      handleLabel: props.handleLabel ?? "Drag to close",
      closeLabel: props.closeLabel ?? "Close",
      ...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion }),
      ...(props.onOpenChange === undefined ? {} : { onOpenChange: props.onOpenChange }),
      ...(props.onDismiss === undefined ? {} : { onDismiss: props.onDismiss }),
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
  const bodyPart = usePart(handle, "body", () => ({
    children: (
      <>
        {content}
        {descriptions() === undefined ? null : descriptionNodes(descriptions() ?? [])}
      </>
    ),
  }));
  const panelContent = usePart(handle, "panel-content", () => ({}));
  const title = usePart(handle, "title", () => ({ children: props.label ?? "Sheet" }));
  const description = usePart(handle, "description", () => ({ children: props.description ?? "" }));
  const grabber = usePart(handle, "handle", () => ({}));
  const close = usePart(handle, "close", () => ({ children: "\u00d7" }));

  const root = usePart<SheetPartState>(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      style: mergedStyle(handle.part("root")?.attrs["style"], props.style),
      ...(props.ref === undefined ? {} : { ref: props.ref }),
      children: (
        <>
          {grabber}
          {bodyPart}
          {panelContent}
          {title}
          {description}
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

/**
 * A sheet configured as a drawer: one side, one place.
 *
 * The same primitive with the edge fixed and the list of places narrowed to one
 * entry, so there is nothing to re-implement and nothing to keep in sync.
 */
export function SheetDrawer(
  props: Omit<SheetProps, "side" | "detents"> & {
    side?: "left" | "right" | undefined;
    detent?: SheetDetent | undefined;
  },
): JSX.Element {
  // `side` and `detent` are the wrapper's own names; splitting keeps `detent`
  // from reaching the panel as an element attribute and keeps the rest live.
  const [local, rest] = splitProps(props, ["side", "detent"]);
  return (
    <Sheet {...rest} side={local.side ?? "right"} detents={[local.detent ?? "content"]} />
  );
}

/** A controller for a `Sheet`: its api, once the panel is mounted. */
export function createSheetController(): Controller<PrimitiveSheetApi> {
  return createController<PrimitiveSheetApi>();
}
