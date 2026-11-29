/**
 * @stable
 */
import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { toastPrimitive, toastStatusGlyph } from "@ui-kit/core/primitives/toast";
import type {
  PrimitiveToastApi,
  PrimitiveToastItem,
  PrimitiveToastOptions,
  ToastMessage,
  ToastPosition,
  ToastSchedule,
} from "@ui-kit/core/primitives/toast";
import { descriptionNode } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

// Toasts on the headless path.
//
// `toastPrimitive` owns the message list's consequences — the dismissed record,
// the exit snapshot, the timers and their pause/resume, and every part's
// attributes and listeners. This file owns the elements: the region is portalled
// into the layer root, each message set is rendered from the primitive's state,
// and the entry/exit watchers (`beginEnter`/`whenSettled`) run on the elements
// they were written for.
//
// The two things a DOM-free kernel cannot do are both here:
//
// - `api.reconcile()` starts whatever timers the message list is owed. The
//   view-based component ran it from an effect that watched `messages`; a layout
//   effect after every commit is the same moment, and reconcile is idempotent.
// - The exit is settled by the DOM, not by the primitive: `whenSettled` reports
//   when the closing node finished animating, and `api.settle(id)` drops the
//   snapshot then. The same call is what prunes the entry record.
//
// The message's own chrome is the reference's: a title row with the status glyph
// and the words, an optional description, an optional footer (action plus its
// remaining-time ring, and/or a determinate progress bar) and a close button.
// Every one of those is a part of the primitive, so the exported composition
// surface and the whole component render the same attributes and listeners.

/** The region's part state, as a render function sees it. */
interface ToastRegionState {
  readonly items: readonly PrimitiveToastItem[];
  readonly expanded: boolean;
  readonly label: string;
  readonly position: ToastPosition;
  readonly state: string;
}

export type ToastProps = {
  /** The host's messages, in render order. */
  messages?: readonly ToastMessage[] | undefined;
  /** Accessible name of the region. */
  label?: string | undefined;
  /** Accessible name of every close button, one name for the whole region. */
  dismissLabel?: string | undefined;
  /** Where the region is anchored; a styling and stacking decision. */
  position?: ToastPosition | undefined;
  /** Reports a removal; the host owns the list that follows. */
  onDismiss?: ((id: string) => void) | undefined;
  /** Reports an action-button press; the host decides what it does. */
  onAction?: ((id: string) => void) | undefined;
  /** Timer injection; defaults to a setTimeout wrapper. */
  schedule?: ToastSchedule | undefined;
  /** The clock remaining-time math reads. Defaults to Date.now. */
  now?: (() => number) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the region's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<ToastRegionState>, ToastRegionState> | undefined;
  /** The region's element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`dismiss`, `settle`, the pointer/focus verbs) while mounted. */
  controller?: Controller<PrimitiveToastApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** One empty list, so a missing prop does not look like a change per render. */
const NO_MESSAGES: readonly ToastMessage[] = [];

export function Toast(props: ToastProps): ReactNode {
  const {
    messages,
    label = "Notifications",
    dismissLabel = "Dismiss",
    position = "bottom-right",
    onDismiss,
    onAction,
    schedule,
    now,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(toastPrimitive, {
    messages: messages ?? NO_MESSAGES,
    label,
    dismissLabel,
    position,
    ...(onDismiss === undefined ? {} : { onDismiss }),
    ...(onAction === undefined ? {} : { onAction }),
    ...(schedule === undefined ? {} : { schedule }),
    ...(now === undefined ? {} : { now }),
  });

  const api = handle.api;
  useControllerAttach(controller, api);
  const state = handle.state as unknown as ToastRegionState;
  const items = state.items ?? [];

  return usePart<ToastRegionState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: items.map((item, index) => (
        <ToastItem
          key={item.id}
          handle={handle as never}
          item={item}
          index={index}
        />
      )),
    },
    render as never,
    { portal: true },
  );
}

Toast.displayName = "Toast";

/** One message set: the repeated unit of the region. */
function ToastItem(props: {
  readonly handle: HeadlessHandle<PrimitiveToastOptions, unknown, unknown>;
  readonly item: PrimitiveToastItem;
  readonly index: number;
}): ReactNode {
  const { item, index } = props;
  const handle = props.handle;

  const address = { index };
  const icon = usePart(
    handle,
    "icon",
    { children: descriptionNode(toastStatusGlyph(item.status)) },
    undefined,
    address,
  );
  const title = usePart(
    handle,
    "title",
    { children: createElement(Fragment, null, icon, item.message.title) },
    undefined,
    address,
  );
  const description = usePart(
    handle,
    "description",
    { children: item.message.description },
    undefined,
    address,
  );
  // The fill circle is a part of its own (its `data-part` and animation style
  // come from the primitive), so it is rendered with its static geometry and
  // the primitive's props merged over it.
  const ringFill = usePart(
    handle,
    "timer-ring-fill",
    {
      cx: "8",
      cy: "8",
      r: "7",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      pathLength: "100",
    },
    undefined,
    address,
  );
  const ring = usePart(
    handle,
    "timer-ring",
    {
      children: (
        <svg viewBox="0 0 16 16" width="16" height="16" focusable="false">
          <circle
            cx="8"
            cy="8"
            r="7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            opacity="0.25"
          />
          {ringFill}
        </svg>
      ),
    },
    undefined,
    address,
  );
  const action = usePart(
    handle,
    "action",
    { children: item.message.action?.label },
    undefined,
    address,
  );
  const actions = usePart(
    handle,
    "actions",
    { children: createElement(Fragment, null, ring, action) },
    undefined,
    address,
  );
  const progressFill = usePart(handle, "progress-fill", {}, undefined, address);
  const progress = usePart(
    handle,
    "progress",
    { children: progressFill },
    undefined,
    address,
  );
  const footer = usePart(
    handle,
    "footer",
    { children: createElement(Fragment, null, actions, progress) },
    undefined,
    address,
  );
  const close = usePart(handle, "close", { children: "×" }, undefined, address);

  return usePart(
    handle,
    "toast",
    {
      children: createElement(Fragment, null, title, description, footer, close),
    },
    undefined,
    address,
  );
}

export { ToastRoot, ToastTitle, ToastDescription, ToastClose } from "./toast-parts";
export type { ToastRootProps } from "./toast-parts";

/** A controller for a `Toast`: its api, once the region is mounted. */
export function createToastController(): Controller<PrimitiveToastApi> {
  return createController<PrimitiveToastApi>();
}
