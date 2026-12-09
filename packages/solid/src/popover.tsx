// The Solid adapter for the data-driven popover.
//
// `popoverPrimitive` owns the open value, the disabled veto and the panel's
// attributes; Solid owns the element. The split, the portal and the fixed
// positioning are the same ones ./hover-card documents — the kernel is DOM-free,
// so the position binding, the presence observer, the dismissals
// and, unlike the hover card, the modal focus trap, the inert page, the scroll
// lock and the focus hand-back all live here.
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
//   close() always works.
// - `children` are the panel's content: descriptions (`Child[]`) render directly
//   inside it while it shows, and Solid nodes render into its content slot —
//   which exists in both states, so the host's nodes are not re-created by an
//   open/close round trip.
//
// Solid's server render has no portal (server.js:822-824), so the panel has no
// server markup: like every portalled part in this adapter, it is client-only.
//
// @stable — follows semver.

import { createMemo } from "solid-js";
import type { JSX } from "solid-js";
import type { Child, LayerPhase, PopupPlacement, PositionAnchor, PositionAnchorInput, PositionOffset } from "@bevelo/core";
import { popoverPrimitive } from "@bevelo/core/primitives/popover";
import type { PrimitivePopoverApi, PrimitivePopoverFinalFocus, PrimitivePopoverInitialFocus } from "@bevelo/core/primitives/popover";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender, PartOptions } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";
import { descriptionChannel } from "./description-content";
import { createOverlayController, overlayContent, useOverlay } from "./overlay-controller";
import type { OverlayChildren, OverlayController } from "./overlay-controller";

/** The panel's part state, as a render function sees it. */
interface PopoverPartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly modal: boolean;
  readonly phase: LayerPhase;
  readonly showing: boolean;
  readonly state: "open" | "closed";
}

/** What the `ref` receives: the primitive's api plus the panel element. */
export interface PopoverHandle {
  readonly api: PrimitivePopoverApi;
  readonly element: HTMLElement;
}

export interface PopoverProps {
  /** The host's value. A present value makes the panel controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  /** Refuses every open the component itself can perform. */
  disabled?: boolean;
  /** Whether the page behind is inert and focus is trapped while open. */
  modal?: boolean | "trap-focus";
  /** What receives focus when the panel opens. */
  initialFocus?: PrimitivePopoverInitialFocus;
  /** Where focus goes when the panel closes while focus is inside it. */
  finalFocus?: PrimitivePopoverFinalFocus;
  /** Preferred side; flips when there is no room. */
  placement?: PopupPlacement;
  /** Gap between the anchor and the panel, in pixels. */
  offset?: PositionOffset;
  /** Accessible name for the panel. */
  label?: string;
  /** The anchor element or rectangle object; read again on every reposition. */
  anchor?: PositionAnchor;
  /** The panel content: descriptions, Solid nodes for the content slot, or a function of `{ payload, close }`. */
  children?: OverlayChildren<readonly Child[]>;
  /** Reported whenever the open value changes. */
  onOpenChange?: (open: boolean) => void;
  /** Reports that the panel finished opening or closing, after any animation. */
  onOpenChangeComplete?: (open: boolean) => void;
  /** Opens the panel from detached triggers; it follows whichever trigger opened it. */
  controller?: OverlayController<any, any>;
  /** Reported whenever a trigger or `open()` changes the payload the content renders. */
  onPayloadChange?: (payload: unknown) => void;
  /** Where the panel is portalled; the layer root when left out. */
  container?: HTMLElement | (() => HTMLElement | undefined);
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: HeadlessPartRender<PopoverPartState>;
  /** Solid's ref channel: the api plus the element, once it exists. */
  ref?: (handle: PopoverHandle | null) => void;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = [
  "open",
  "defaultOpen",
  "disabled",
  "modal",
  "initialFocus",
  "finalFocus",
  "placement",
  "offset",
  "label",
  "anchor",
  "onOpenChange",
  "onOpenChangeComplete",
  "controller",
  "onPayloadChange",
  "container",
  "ref",
] as const;

/** Where the panel sits before the engine writes a transform. */
const BASE_STYLE = { position: "fixed", left: "0", top: "0" } as const;

/**
 * A controller for `Popover`'s `controller` prop and its `overlayTrigger`
 * triggers: the panel follows whichever trigger opened it, and a children
 * function receives that trigger's `{ payload, close }`.
 */
export const createPopoverController = createOverlayController;

export function Popover(props: PopoverProps): JSX.Element {
  const overlay = useOverlay(props.controller, {
    isOpen: () => api.isOpen(),
    request: (open) => {
      if (open) api.open();
      else api.close();
    },
    payloadChanged: (payload) => props.onPayloadChange?.(payload),
  });
  const readAnchor = (): PositionAnchorInput | undefined => {
    const current = props.anchor;
    return typeof current === "function" ? current() : current ?? undefined;
  };
  const anchor = (): PositionAnchor | undefined =>
    props.controller === undefined
      ? props.anchor
      : () => {
          const current = overlay.anchor();
          if (current !== null && current !== undefined) {
            return typeof current === "function" ? current() : current;
          }
          return readAnchor();
        };
  const handle = usePrimitive(
    popoverPrimitive,
    () => ({
      ...(props.open === undefined ? {} : { open: props.open }),
      ...(props.defaultOpen === undefined ? {} : { defaultOpen: props.defaultOpen }),
      disabled: props.disabled === true,
      modal: props.modal ?? false,
      initialFocus: props.initialFocus ?? "first",
      ...(props.finalFocus === undefined ? {} : { finalFocus: props.finalFocus }),
      placement: props.placement ?? "bottom",
      offset: props.offset ?? 8,
      label: props.label ?? "",
      ...(anchor() === undefined ? {} : { anchor: anchor() }),
      onOpenChange: (open: boolean) => {
        props.onOpenChange?.(open);
        overlay.connection.report(open);
      },
      ...(props.onOpenChangeComplete === undefined
        ? {}
        : { onOpenChangeComplete: props.onOpenChangeComplete }),
    }),
  );

  const api: PrimitivePopoverApi = handle.api;
  overlay.connection.attach();
  // One read of the host's children, memoised: reading `props.children` creates
  // the host's child components, so the shape check and the panel must share
  // one value rather than each read it.
  const children = createMemo(() => overlayContent(props.children, overlay.scope()));
  const description = createMemo(() => descriptionChannel(children()));
  const solidContent = createMemo(() =>
    description() === undefined ? (children() as JSX.Element) : null,
  );
  const descriptionView = createMemo(() => {
    const list = description();
    return list === undefined ? null : descriptionNodes(list);
  });
  const contentSlot = createMemo(() => (
    <div data-slot="content">{solidContent()}</div>
  ));
  const panelSlot = createMemo(() => <div data-slot="panel-content" />);

  const target = typeof props.container === "function" ? props.container() : props.container;
  const partOptions: PartOptions = target === undefined ? { portal: true } : { portal: true, mount: target };
  const childrenView = createMemo(() => [
    contentSlot(),
    // The description channel renders after the slot, and only while the panel
    // is showing: unlike the host's nodes they are not content with state to
    // keep, and a closed panel exposes nothing.
    (handle.state() as unknown as PopoverPartState).showing && description() !== undefined
      ? descriptionView()
      : null,
    panelSlot(),
  ]);

  return usePart<PopoverPartState>(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      style:
        typeof props.style === "string"
          ? props.style
          : { ...BASE_STYLE, ...(props.style ?? {}) },
      ...(props.ref === undefined
        ? {}
        : {
            ref: (node: HTMLElement | null) => {
              props.ref?.(node === null ? null : { api, element: node });
            },
          }),
      children: childrenView(),
    }),
    props.render,
    partOptions,
  );
}

