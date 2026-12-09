// The Solid adapter for the tooltip primitive.
//
// The primitive owns the state, the two delays, the hover gate and every
// attribute; Solid owns the element. This is the same split React's
// ../react/src/tooltip.tsx documents in full, with Solid's idioms:
//
// - The component body runs once, so every reader is an accessor and the
//   DOM half is one `createEffect`. It reads `handle.revision()` first, which
//   subscribes it to the primitive, and `panel()`, which subscribes it to the
//   element; a change to either re-runs the effect.
// - The options are a function, so the adapter's update effect tracks exactly
//   the props the wrapper reads. An option that was never passed is not sent, so
//   the primitive's defaults survive.
// - `children` are Solid nodes: JSX is portalled nowhere (Solid renders it in
//   place), and a `Child[]` description list is rendered with
//   ./headless-props' `descriptionNodes`.
//
// ## Where the bubble lives
//
// Unlike React's wrapper, this one does not portal the bubble into core's layer
// root: a Solid tooltip renders where the host wrote it, with fixed positioning,
// and the kernel has no portal flag to decide otherwise. A Solid host that needs
// the layer root can pass the element's own container and style it.
//
// @stable — follows semver.

import { createMemo } from "solid-js";
import type { JSX } from "solid-js";
import { tooltipPrimitive } from "@bevelo/core";
import { hoverCapability } from "@bevelo/dom";
import type {
  Child,
  LayerPhase,
  PopupPlacement,
  PositionAnchor,
  PrimitiveTooltipApi,
  Schedule,
} from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";
import { descriptionChannel } from "./description-content";
import { createOverlayController, overlayContent, useOverlay } from "./overlay-controller";
import type { OverlayChildren, OverlayController } from "./overlay-controller";

/**
 * The root part's state, as a render function sees it. Not exported: the
 * subpath's public surface is `Tooltip` and `TooltipProps`.
 */
interface TooltipPartState {
  readonly open: boolean;
  readonly phase: LayerPhase;
  readonly state: "open" | "closed";
}

/** What the `ref` receives: the primitive's api plus the panel element. */
interface TooltipHandle {
  readonly api: PrimitiveTooltipApi;
  readonly element: HTMLElement;
}

export interface TooltipProps {
  /** The text the tooltip shows and announces. */
  label?: string;
  /** The rich form of `label`: descriptions, Solid nodes, or a function of `{ payload }`. */
  children?: OverlayChildren<readonly Child[]>;
  /** Shares one bubble between `overlayTrigger` triggers in hover mode; it follows the hovered one. */
  controller?: OverlayController<any, any>;
  /** Whether the device can hover; defaults to the platform probe. */
  canHover?: () => boolean;
  /** The host's value. A present value makes the tooltip controlled. */
  open?: boolean;
  /** What is shown when the host does not control it. */
  defaultOpen?: boolean;
  /** How long show() waits before opening, in milliseconds. */
  delayDuration?: number;
  /** How long hide() waits before closing, in milliseconds. */
  closeDelay?: number;
  /** The anchor element, rectangle, point or selector; read again on every reposition. */
  anchor?: PositionAnchor | undefined;
  /** Preferred side; flips when there is no room. */
  placement?: PopupPlacement;
  /** The bubble's id, for aria-describedby. Generated when empty. */
  id?: string;
  /** Reported whenever the open value changes. */
  onOpenChange?: (open: boolean) => void;
  /** The clock the delays run on. Defaults to setTimeout. */
  schedule?: Schedule;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Solid's ref channel: the api plus the element, once it exists. */
  ref?: (handle: TooltipHandle | null) => void;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = ["label", "open", "defaultOpen", "delayDuration", "closeDelay", "anchor", "placement", "id", "onOpenChange", "schedule", "controller", "canHover", "ref"] as const;

/**
 * A controller shared by one `Tooltip` and any number of `overlayTrigger`
 * triggers in hover mode: the bubble follows the hovered trigger and a children
 * function receives its `{ payload }`.
 */
export const createTooltipController = createOverlayController;

/** Where the bubble sits before the engine writes a transform. */
const BASE_STYLE = { position: "fixed", left: "0", top: "0" } as const;

export function Tooltip(props: TooltipProps): JSX.Element {
  const overlay = useOverlay(props.controller, {
    isOpen: () => api.isOpen(),
    request: (open) => {
      if (open) api.show();
      else api.hide();
    },
  });
  const anchor = (): PositionAnchor | undefined =>
    props.controller === undefined
      ? props.anchor
      : () => {
          const current = overlay.anchor() ?? props.anchor ?? undefined;
          return typeof current === "function" ? current() : current ?? undefined;
        };
  const handle = usePrimitive(
    tooltipPrimitive,
    () => ({
      label: props.label ?? "",
      ...(props.open === undefined ? {} : { open: props.open }),
      ...(props.defaultOpen === undefined ? {} : { defaultOpen: props.defaultOpen }),
      ...(props.delayDuration === undefined ? {} : { delayDuration: props.delayDuration }),
      ...(props.closeDelay === undefined ? {} : { closeDelay: props.closeDelay }),
      ...(props.id === undefined ? {} : { id: props.id }),
      onOpenChange: (open: boolean) => {
        props.onOpenChange?.(open);
        overlay.connection.report(open);
      },
      ...(props.schedule === undefined ? {} : { schedule: props.schedule }),
      ...(anchor() === undefined ? {} : { anchor: anchor() }),
      placement: props.placement ?? "top",
      canHover: props.canHover ?? hoverCapability,
    }),
  );

  const api: PrimitiveTooltipApi = handle.api;
  overlay.connection.attach();
  // One read of the host's children, memoised: reading `props.children` creates
  // the host's child components, so the shape check and the slot must share one
  // value rather than each read it.
  const children = createMemo(() => overlayContent(props.children, overlay.scope()));

  // The description channel renders after the content slot; the label is its
  // fallback.
  const description = (): readonly Child[] | undefined => descriptionChannel(children());
  const body = (): JSX.Element => {
    const list = description();
    if (list !== undefined && list.length > 0) {
      return descriptionNodes(list);
    }
    return (props.label ?? "") === "" ? null : (props.label as string);
  };

  const slot = usePart(handle, "content", () => ({
    children: description() === undefined ? (children() as JSX.Element) : undefined,
  }));

  return usePart<TooltipPartState>(handle, "root", () => ({
    ...hostProps(props as unknown as Record<string, unknown>, OWNED),
    style: typeof props.style === "string" ? props.style : { ...BASE_STYLE, ...(props.style ?? {}) },
    ...(props.ref === undefined
      ? {}
      : {
          ref: (node: HTMLElement | null) => {
            props.ref?.(node === null ? null : { api, element: node });
          },
        }),
    children: (
      <>
        {slot}
        {body()}
      </>
    ),
  }));
}
