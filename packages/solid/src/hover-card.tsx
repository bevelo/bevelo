// The Solid adapter for the hover-card primitive.
//
// The primitive owns the open value, the two longer delays, the hover gate and
// every attribute; Solid owns the element. The split, the no-portal decision and
// the fixed positioning are the same ones ./tooltip documents — including why
// the bubble stays where the host wrote it instead of moving to the layer root.
//
// Two differences are the card's own: it is a `role="dialog"` named by `label`,
// and its children are the card's content, rendered directly inside the panel and
// only while `state.showing` (open or exiting). A closing card keeps its content
// while it fades instead of animating an empty box.
//
// @stable — follows semver.

import { createMemo } from "solid-js";
import type { JSX } from "solid-js";
import { hoverCardPrimitive } from "@bevelo/core";
import { hoverCapability } from "@bevelo/dom";
import type {
  Child,
  LayerPhase,
  PopupPlacement,
  PrimitiveHoverCardApi,
  Schedule,
} from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";
import { descriptionChannel } from "./description-content";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/**
 * The root part's state, as a render function sees it. Not exported: the
 * subpath's public surface is `HoverCard` and `HoverCardProps`.
 */
interface HoverCardPartState {
  readonly open: boolean;
  readonly phase: LayerPhase;
  readonly showing: boolean;
  readonly state: "open" | "closed";
}

/** What the `ref` receives: the primitive's api plus the panel element. */
interface HoverCardHandle {
  readonly api: PrimitiveHoverCardApi;
  readonly element: HTMLElement;
}

export interface HoverCardProps {
  /** The host's value. A present value makes the card controlled. */
  open?: boolean;
  /** What is shown when the host does not control it. */
  defaultOpen?: boolean;
  /** How long show() waits before opening, in milliseconds. */
  openDelay?: number;
  /** How long hide() waits before closing, in milliseconds. */
  closeDelay?: number;
  /** The anchor element; read again on every reposition. */
  anchor?: () => Element | undefined;
  /** Preferred side; flips when there is no room. */
  placement?: PopupPlacement;
  /** Accessible name for the card. */
  label?: string;
  /** The preview content: descriptions, or Solid nodes for the panel body. */
  children?: JSX.Element | readonly Child[];
  /** Reported whenever the open value changes. */
  onOpenChange?: (open: boolean) => void;
  /** Receives the card's api (`show`, `hide`, `close`, ...) while mounted. */
  controller?: Controller<PrimitiveHoverCardApi>;
  /** Where the card is portalled; the layer root when left out. */
  container?: HTMLElement | (() => HTMLElement | undefined);
  /** Whether the device can hover; defaults to the platform probe. */
  canHover?: () => boolean;
  /** The clock the delays run on. Defaults to setTimeout. */
  schedule?: Schedule;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Solid's ref channel: the api plus the element, once it exists. */
  ref?: (handle: HoverCardHandle | null) => void;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = ["open", "defaultOpen", "openDelay", "closeDelay", "anchor", "placement", "label", "onOpenChange", "schedule", "controller", "container", "canHover", "ref"] as const;

/** Where the panel sits before the engine writes a transform. */
const BASE_STYLE = { position: "fixed", left: "0", top: "0" } as const;

export function HoverCard(props: HoverCardProps): JSX.Element {
  const handle = usePrimitive(
    hoverCardPrimitive,
    () => ({
      ...(props.open === undefined ? {} : { open: props.open }),
      ...(props.defaultOpen === undefined ? {} : { defaultOpen: props.defaultOpen }),
      ...(props.openDelay === undefined ? {} : { openDelay: props.openDelay }),
      ...(props.closeDelay === undefined ? {} : { closeDelay: props.closeDelay }),
      label: props.label ?? "",
      ...(props.onOpenChange === undefined ? {} : { onOpenChange: props.onOpenChange }),
      ...(props.schedule === undefined ? {} : { schedule: props.schedule }),
      ...(props.anchor === undefined ? {} : { anchor: props.anchor }),
      placement: props.placement ?? "bottom",
      canHover: props.canHover ?? hoverCapability,
    }),
  );

  const api = handle.api;
  useControllerAttach(props.controller, api);
  const target = typeof props.container === "function" ? props.container() : props.container;
  // One read of the host's children, memoised: reading `props.children` creates
  // the host's child components, so the shape check and the panel must share one
  // value rather than each read it.
  const children = createMemo(() => props.children);

  const content = (): JSX.Element => {
    const list = descriptionChannel(children());
    if (list === undefined) {
      return children() as JSX.Element;
    }
    return descriptionNodes(list);
  };

  return usePart<HoverCardPartState>(handle, "root", () => ({
    ...hostProps(props as unknown as Record<string, unknown>, OWNED),
    style: typeof props.style === "string" ? props.style : { ...BASE_STYLE, ...(props.style ?? {}) },
    ...(props.ref === undefined
      ? {}
      : {
          ref: (node: HTMLElement | null) => {
            props.ref?.(node === null ? null : { api, element: node });
          },
        }),
    // The card keeps its content while it fades and drops it while closed.
    // `showing` is the primitive's answer, read reactively.
    children: (handle.state() as unknown as HoverCardPartState).showing ? content() : null,
  }), undefined, target === undefined ? undefined : { portal: true, mount: target });
}

/** A controller for a `HoverCard`: its `show()`, `hide()` and `close()`, once it is mounted. */
export function createHoverCardController(): Controller<PrimitiveHoverCardApi> {
  return createController<PrimitiveHoverCardApi>();
}
