// A drawer, on the headless kernel: the dialog family's panel plus a side, an
// inline size and a drag toward the drawer's own edge.
//
// The family's half — the open value, the reasons, the panel/title/description
// attributes — is ./dialog-family.
// What this file adds is the drawer's own policy:
//
// - `data-side` and `data-size` on the panel, and the inline width/height the
//   size means. The size is a number from the host, not a design token, so it is
//   written inline; 0 leaves the dimension to the stylesheet.
// - the swipe. A pointer drag toward the drawer's own edge moves the panel with
//   the pointer and, on release, dismisses it. The gesture is recognised by
//   @bevelo/dnd's recogniser, which owns "how far is far enough" for a swipe and
//   how a release's velocity is measured; this file feeds it pointer samples
//   taken from `event.timeStamp`, so no clock is read here and a replay decides
//   the same way.
// - the follow transform. It is *rendered*, not written: `state.dragOffset` is
//   the pointer's travel toward the edge (clamped at 0), and the panel's `style`
//   attribute carries the translate. A DOM write would be the adapter's; a
//   rendered attribute is the kernel's, and it keeps the transform and the size
//   in one place.
//
// The dismissal itself is not a second close path: it goes through the family's
// `dismiss`, so `dismissible` is respected, the machine moves once and
// `onOpenChange(false, "swipe")` is reported once, like Escape and an outside
// press. "swipe" is the reason this component adds to the family's vocabulary;
// PrimitiveDrawerDismissReason is the widened type a host sees.
//
// Reduced motion removes only the following — the panel does not chase the
// pointer — and keeps the decision on release: the gesture is still recognised,
// so a swipe past the threshold still dismisses. A drawer with
// `swipeToDismiss: false`, or one that is not `dismissible`, ignores the drag
// entirely.
//
// What stays with the adapter, because the kernel has no element:
// the layer (inert page, scroll lock), the focus trap and hand-back, the
// dismissals, the presence observer, the portal, the pointer capture and the
// initial/restored focus. The drawer's `handle` part is a real button and
// its click is the same request a short press makes.
//
// @stable

import { createGestureRecognizer } from "@bevelo/dnd";
import type { GestureRecognizer } from "@bevelo/dnd";
import { axisOf } from "../foundation/popups";
import { inputPointer } from "../kernel/input";
import type { InputPointer } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { PrimitiveApiContext } from "../primitive";
import type { DialogFamilyApi } from "./dialog-family";
import { bindDrawerRoot, bindPanelCapture, readReducedMotion } from "../bindings/dialog-behavior";
import {
  createDialogFamilyApi,
  dialogFamilySlots,
  dialogPanelAttrs,
} from "./dialog-family";
import type { DialogFamilyOptions, DialogFamilyReason, DialogFamilyState } from "./dialog-family";
import type { AttrValue } from "../description";

/** The edges a drawer can be anchored to. */
export type PrimitiveDrawerSide = "top" | "right" | "bottom" | "left";

/** Why a drawer opened or closed: the dialog family's reasons, plus a swipe and a press on its trigger. */
export type PrimitiveDrawerDismissReason = DialogFamilyReason | "swipe" | "trigger-press";

export type PrimitiveDrawerOptions = DialogFamilyOptions<PrimitiveDrawerDismissReason> & {
  /** The viewport edge the drawer is anchored to. */
  side?: PrimitiveDrawerSide;
  /** Length in px; 0 leaves it to the stylesheet. */
  size?: number;
  /** Whether a drag toward the anchored edge may dismiss the drawer. */
  swipeToDismiss?: boolean;
  /** The grabber's accessible name; rendered only while swiping is allowed. */
  handleLabel?: string;
  /** The close button's accessible name. */
  closeLabel?: string;
  /** How far, in px, a release must have travelled toward the edge to dismiss. */
  dismissThreshold?: number;
  /** The reduced-motion answer; omitted, the adapter supplies the platform's. */
  reducedMotion?: boolean;
};

export type PrimitiveDrawerState = DialogFamilyState & {
  /** How far the panel is dragged toward its edge, px. 0 at rest. */
  dragOffset: number;
};

export type PrimitiveDrawerApi = DialogFamilyApi<PrimitiveDrawerDismissReason> & {
  /** Root listeners, as the primitive feeds them. */
  pointerDown(event: unknown): void;
  pointerMove(event: unknown): void;
  pointerUp(event: unknown): void;
  pointerCancel(event: unknown): void;
  /** A press on the grabber: a short press is a close request, a drag is not. */
  handleClick(): void;
};

/**
 * Velocity, in px/ms, at which a release counts as a fling: fast enough to close
 * without having travelled the distance threshold. It is the recogniser's own
 * `swipeVelocity`, passed to it so the two decisions read the same number.
 */
const FLING_VELOCITY = 0.5;

/** Distance in px a release has to travel toward the edge before it dismisses. */
const DEFAULT_DISMISS_THRESHOLD = 96;

/** The one gesture in flight. Only the pointer that started it owns it. */
interface DragState {
  readonly pointerId: number;
  /** The side at pointerdown: a prop change mid-gesture must not move the goal. */
  readonly side: PrimitiveDrawerSide;
  readonly startX: number;
  readonly startY: number;
  x: number;
  y: number;
}

/** Which way along the axis points at the drawer's edge: right/down are positive. */
function edgeSign(side: PrimitiveDrawerSide): 1 | -1 {
  return side === "left" || side === "top" ? -1 : 1;
}

/** How far the pointer has travelled toward the edge. Negative means away. */
function travelOf(drag: DragState): number {
  const along = axisOf(drag.side) === "x" ? drag.x - drag.startX : drag.y - drag.startY;
  return edgeSign(drag.side) * along;
}

/** The inline transform the panel shows for an offset of `offset` px. */
function transformOf(side: PrimitiveDrawerSide, offset: number): string {
  const signed = edgeSign(side) * offset;
  return axisOf(side) === "x"
    ? `translate(${signed}px, 0px)`
    : `translate(0px, ${signed}px)`;
}

/** The panel's inline style: the size's dimension and the follow transform. */
function panelStyle(
  side: PrimitiveDrawerSide,
  size: number,
  offset: number,
): string | undefined {
  const horizontal = side === "left" || side === "right";
  const declarations: string[] = [];
  if (size > 0) {
    declarations.push(`${horizontal ? "width" : "height"}: ${size}px`);
  }
  if (offset > 0) {
    declarations.push(`transform: ${transformOf(side, offset)}`);
  }
  return declarations.length === 0 ? undefined : declarations.join("; ");
}

export const drawerPrimitive = definePrimitive<
  PrimitiveDrawerOptions,
  PrimitiveDrawerState,
  PrimitiveDrawerApi
>({
  name: "drawer",
  defaults: {
    defaultOpen: false,
    modal: true,
    dismissible: true,
    initialFocus: "first",
    label: "Drawer",
    id: "",
    idSeed: "",
    description: "",
    children: [],
    side: "bottom",
    size: 0,
    swipeToDismiss: true,
    handleLabel: "Drag to close",
    closeLabel: "Close",
    dismissThreshold: DEFAULT_DISMISS_THRESHOLD,
  },
  options: {
    open: "boolean",
    defaultOpen: "boolean",
    modal: "boolean",
    dismissible: "boolean",
    initialFocus: "string",
    label: "string",
    id: "string",
    idSeed: "value",
    description: "string",
    children: "value",
    onOpenChange: "callback",
    side: "string",
    size: "number",
    swipeToDismiss: "boolean",
    handleLabel: "string",
    closeLabel: "string",
    dismissThreshold: "number",
    reducedMotion: "boolean",
  },
  controlled: ["open"],
  state: (options) => ({
    open: options.open ?? options.defaultOpen === true,
    phase: "idle",
    backdropPhase: "idle",
    dragOffset: 0,
  }),
  sync: (_options, state) =>
    // A close during a drag (Escape, the close button) leaves no follow behind:
    // the next open must not start translated.
    !state.open && state.dragOffset !== 0 ? { dragOffset: 0 } : undefined,
  api: (context) => createDrawerApi(context),
  slots: (state, options) => {
    const size = Number.isFinite(options.size) ? Math.max(0, options.size ?? 0) : 0;
    const style = panelStyle(options.side ?? "bottom", size, state.dragOffset);
    return {
      ...dialogFamilySlots<
        PrimitiveDrawerOptions,
        PrimitiveDrawerState,
        PrimitiveDrawerApi,
        PrimitiveDrawerDismissReason
      >("drawer", options, state),
      // The panel is the root: the element the adapter already holds. No
      // `data-part` marker — "panel" is base.css's name for the command
      // palette's own dialog root, and marking every drawer with it would
      // restyle all of them.
      root: {
        tag: "div",
        role: "dialog",
        portal: true,
        selects: (current, opts) => [
          current.open,
          current.phase,
          current.dragOffset,
          opts.side,
          opts.size,
          opts.modal,
          opts.dismissible,
          opts.initialFocus,
          opts.label,
          opts.description,
          opts.id,
          opts.reducedMotion,
        ],
        state: (current) => ({
          open: current.open,
          state: current.open ? "open" : "closed",
          phase: current.phase,
          side: options.side ?? "bottom",
          size,
          dragging: current.dragOffset > 0,
          dragOffset: current.dragOffset,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          ...dialogPanelAttrs("drawer", options, current),
          "data-side": options.side ?? "bottom",
          "data-size": size,
          "data-dragging": current.dragOffset > 0 ? "" : undefined,
          style,
        }),
        on: (_current, _options, ctx) => ({
          pointerdown: (event) => ctx.api.pointerDown(event),
          pointermove: (event) => ctx.api.pointerMove(event),
          pointerup: (event) => ctx.api.pointerUp(event),
          pointercancel: (event) => ctx.api.pointerCancel(event),
        }),
        bind: bindDrawerRoot,
      },
      // The grabber: the pointer's affordance for the swipe, so it exists only
      // while swiping is allowed. A real button (a press without travel is a
      // close request) but not a tab stop: a drawer opens onto its first field,
      // never onto its grip.
      handle: {
        tag: "button",
        when: () => options.swipeToDismiss !== false,
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          tabindex: -1,
          "data-part": "handle",
          "data-slot": "drawer-handle",
          "aria-label": options.handleLabel ?? "Drag to close",
        }),
        on: (_current, _options, ctx) => ({
          click: () => ctx.api.handleClick(),
        }),
        bind: bindPanelCapture,
      },
      // The visible way out, which works even when Escape and outside presses are
      // deferred: a close request, not a dismissal.
      close: {
        tag: "button",
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "data-part": "close",
          "data-slot": "drawer-close",
          "aria-label": options.closeLabel ?? "Close",
        }),
        on: (_current, _options, ctx) => ({
          click: () => ctx.api.closeWith("close-press"),
        }),
      },
    };
  },
  agent: {
    actions: {
      open: {},
      close: {},
      toggle: {},
    },
  },
});

/** The gesture half of the api: one recogniser, one gesture at a time. */
function createDrawerApi(
  context: PrimitiveApiContext<PrimitiveDrawerOptions, PrimitiveDrawerState>,
): PrimitiveDrawerApi {
  const family = createDialogFamilyApi<
    PrimitiveDrawerOptions,
    PrimitiveDrawerState,
    PrimitiveDrawerDismissReason
  >(context, (open, reason) => context.emit("onOpenChange", open, reason));

  // The recogniser stores no clock and no timer: samples carry their own time,
  // so a test decides what "long" and "fast" mean by choosing timestamps.
  const recognizer: GestureRecognizer = createGestureRecognizer({
    swipeVelocity: FLING_VELOCITY,
  });
  let drag: DragState | undefined;
  // A press that travelled is a drag, and the click the browser fires after it
  // is not a second request to close: the grabber's click is suppressed once.
  let travelled = false;

  const threshold = (): number => {
    const requested = context.options().dismissThreshold;
    return Number.isFinite(requested) ? Math.max(0, requested ?? DEFAULT_DISMISS_THRESHOLD) : DEFAULT_DISMISS_THRESHOLD;
  };

  /** Feeds one sample to the recogniser, with the host's timestamp. */
  const feed = (
    type: "down" | "move" | "up" | "cancel",
    event: InputPointer,
    pointers: number,
  ): void => {
    recognizer.handle({
      type,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      pointers,
    });
  };

  const pointerDown = (input: unknown): void => {
    const event = inputPointer(input);
    if (event === undefined) {
      return;
    }
    // One gesture at a time: a second finger is ignored rather than joined, and
    // a right-click or a non-primary pointer never drags a panel.
    if (drag !== undefined || event.isPrimary === false) {
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    const current = context.options();
    if (current.swipeToDismiss === false || current.dismissible === false || !family.isOpen()) {
      return;
    }
    travelled = false;
    drag = {
      pointerId: event.pointerId,
      side: current.side ?? "bottom",
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
    };
    // A recogniser that reported on the previous press has reset itself when the
    // last pointer lifted; this is belt and braces for an interrupted gesture.
    recognizer.reset();
    feed("down", event, 1);
  };

  const pointerMove = (input: unknown): void => {
    const event = inputPointer(input);
    if (event === undefined || drag === undefined) {
      return;
    }
    if (event.pointerId !== drag.pointerId) {
      return;
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    feed("move", event, 1);
    const reduced = context.options().reducedMotion ?? readReducedMotion();
    const offset = Math.max(0, travelOf(drag));
    // Reduced motion leaves the panel where it is: the gesture is still
    // recognised, so the release can still dismiss.
    context.set({ dragOffset: reduced ? 0 : offset });
  };

  const pointerUp = (input: unknown): void => {
    const event = inputPointer(input);
    if (event === undefined || drag === undefined) {
      return;
    }
    if (event.pointerId !== drag.pointerId) {
      return;
    }
    const finished = drag;
    drag = undefined;
    const settled = recognizer.handle({
      type: "up",
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      pointers: 0,
    });
    recognizer.reset();
    context.set({ dragOffset: 0 });

    const axis = axisOf(finished.side);
    const sign = edgeSign(finished.side);
    const start = axis === "x" ? finished.startX : finished.startY;
    const end = axis === "x" ? event.clientX : event.clientY;
    const travel = sign * (end - start);
    const speed =
      settled === undefined
        ? 0
        : sign * (axis === "x" ? settled.velocity.x : settled.velocity.y);
    // "Above" is strict, matching the recogniser's own velocity comparison: a
    // release exactly at the number is a drag, not a fling.
    const flung = settled?.kind === "swipe" && speed > FLING_VELOCITY;

    if (travel <= 0) {
      // The other way: the panel never left its edge, so there is nothing to
      // dismiss and the release is not a gesture this component acts on.
      return;
    }
    travelled = true;
    if (flung || travel >= threshold()) {
      // Same path as Escape: one report, `dismissible` respected.
      family.dismiss("swipe");
    }
  };

  const pointerCancel = (input: unknown): void => {
    const event = inputPointer(input);
    if (event === undefined || drag === undefined) {
      return;
    }
    if (event.pointerId !== drag.pointerId) {
      return;
    }
    drag = undefined;
    feed("cancel", event, 0);
    recognizer.reset();
    context.set({ dragOffset: 0 });
  };

  /**
   * A press on the grabber that travelled is the drag, not a second request: the
   * click the browser fires after a pointerup is suppressed once. A press that
   * did not travel is the same request made without a gesture, and takes the same
   * dismissal path so `dismissible` and the reported reason hold.
   */
  const handleClick = (): void => {
    const wasDrag = travelled;
    travelled = false;
    if (wasDrag || !family.isOpen()) {
      return;
    }
    family.dismiss("swipe");
  };

  return { ...family, pointerDown, pointerMove, pointerUp, pointerCancel, handleClick };
}
