// A sheet: a dialog-family panel that comes from an edge, rests on the places it
// was given, follows a finger, and hands a pull to its own scroll body before
// taking it.
//
// The sheet is the dialog family's third configuration, beside drawer.ts and
// alert-dialog.ts: the layer, the backdrop, the focus trap, inertness, Escape,
// outside presses and the focus hand-back are all `setupDialog`, and every
// decision about where the sheet is — the detents, the drag's rubber band, the
// release, the scroll hand-off — is the popups foundation's
// (foundation/popups/sheet-detents.ts, sheet-drag.ts, sheet-dismiss.ts and
// sheet-scroll.ts). This file is the wiring between the two; it is not a second
// mechanism, and the geometry is the foundation's numbers, unchanged.
//
// What the sheet adds to the family, as attributes on the panel:
//
//   data-side       which edge it is attached to. The extent is a height for
//                   top/bottom and a width for left/right, written inline
//                   because it is a measurement the host never sees as a class.
//   data-detent     the resting place's id ("0.5", "1", "content") at rest.
//   data-dragging   the gesture is live: the stylesheet turns the size
//                   transition off so the sheet follows the finger instead of
//                   easing toward it.
//   data-part=body  the body scroll region, the element the hand-off reads and
//                   a pull over it scrolls before the sheet moves.
//
// The body region is the one structural thing a sheet adds: the family's content
// slot and the host's children are rendered inside it (see `body` in
// setupDialog's options) rather than directly in the panel, so the scroll
// hand-off reads one element whether the host's content arrived as descriptions
// or through the adapter's slot. The grabber and the close button are the
// sheet's own parts, as the drawer's are; the title and the description are the
// family's.
//
// States and events. The state is the family's — "open" and "closed", exposed as
// data-state — plus the resting place (data-detent) and the live gesture
// (data-dragging). `onOpenChange(open, reason)` reports every request (the
// family's contract), `onDismiss(reason)` narrows that to the closes and is the
// shape a host that only logs dismissals wants, and `onDetentChange(index,
// detent)` reports a settle on a different place than the one the gesture
// started from. "drag" is the reason a gesture adds to the family's vocabulary;
// SheetDismissReason is the widened type hosts see.
//
// @experimental — the popups foundation under it is experimental; the shape may
// change in any minor release, and it becomes @stable with that foundation.

import { defineComponent, prop } from "../component";
import type { ResolvedProps, SetupContext } from "../component";
import {
  DISMISS_DISTANCE,
  FLICK_VELOCITY,
  decideSheetRelease,
  dragTravel,
  handoffScroll,
  largestDetent,
  resolveDetents,
  sheetDraggable,
  sheetExtent,
} from "../foundation/popups";
import type { ResolvedDetent, SheetDetent, SheetDirection } from "../foundation/popups";
import { prefersReducedMotion } from "../platform";
import type { AttrValue, Child } from "../render";
import { dialogProps, setupDialog } from "./dialog";
import type { DialogApi, DialogControls, DialogDismissReason } from "./dialog";

/** Why a sheet closed: the dialog family's reasons, plus the one a drag adds. */
export type SheetDismissReason = DialogDismissReason | "drag";

/** The schema, spread from the family's so every dialog prop works here too. */
const sheetProps = {
  ...dialogProps,
  /** The edge the sheet comes from. Physical, like the foundation's. */
  side: prop.choice(["bottom", "top", "left", "right"] as const, "bottom"),
  /**
   * Where it can rest, as the foundation writes them: up to 1 is a fraction of
   * the axis, above it is px, and "content" is the sheet's own size. Resolving
   * them is `resolveDetents`' job — capped by the content, merged within a
   * pixel, zeros dropped — not this component's.
   */
  detents: prop.list<SheetDetent>(["content"]),
  /** The index in `detents` the sheet opens on. */
  defaultDetent: prop.number(0),
  /** Reports the place it settled on, with the value the host wrote. */
  onDetentChange: prop.fn<(index: number, detent: SheetDetent) => void>(),
  /** Travel, px past the lowest place, that a release has to cover. */
  dismissDistance: prop.number(DISMISS_DISTANCE),
  /** Speed, px/ms, that turns a release into a flick. */
  flickVelocity: prop.number(FLICK_VELOCITY),
  /**
   * Whether a pull away from closing grows the sheet before its body scrolls.
   * True is what a half-height sheet needs; false is the list-first behaviour.
   */
  expandOnScroll: prop.boolean(true),
  /**
   * The grabber's accessible name. The grabber is rendered while it can do
   * something: more than one place, or a way to close.
   */
  handleLabel: prop.text("Drag to close"),
  /** The close button's accessible name. */
  closeLabel: prop.text("Close"),
  /** The reduced-motion answer; omitted, the platform's media query decides. */
  reducedMotion: prop.data<boolean>(),
  /**
   * The family's change report, widened so "drag" reaches the host as a type
   * rather than as a comment.
   */
  onOpenChange: prop.fn<(open: boolean, reason: SheetDismissReason) => void>(),
  /** Every close, with its reason, and nothing else: the narrowed report. */
  onDismiss: prop.fn<(reason: SheetDismissReason) => void>(),
};

/** One gesture in flight. Only the pointer that started it owns it. */
interface DragState {
  readonly pointerId: number;
  /** The side at pointerdown: a prop change mid-gesture must not move the goal. */
  readonly side: SheetDirection;
  readonly startX: number;
  readonly startY: number;
  /** The extent when the finger landed: a drag can catch a settling sheet. */
  readonly from: number;
  /** The detent the gesture started on, or -1 when it was between places. */
  readonly origin: number;
  /** The scroll body the gesture began in, when it has room to scroll first. */
  readonly scroll: HTMLElement | undefined;
  /** Travel, px toward the closing edge, at the latest sample. */
  travel: number;
  /** The latest sample's timestamp, for the release's velocity. */
  time: number;
  /** The last movement's speed, px/ms toward closing. The release reads this
   * when the pointer stopped before it lifted: a finger that stopped moving is
   * still a fast flick if it got there fast. */
  velocity: number;
}

const vertical = (side: SheetDirection): boolean => side === "bottom" || side === "top";

/**
 * The space along the sheet's axis: the viewport, which the foundation calls
 * the container. Read per open and per gesture, never per frame.
 */
function containerExtent(side: SheetDirection): number {
  if (typeof window === "undefined") {
    return 0;
  }
  const value = vertical(side) ? window.innerHeight : window.innerWidth;
  return Number.isFinite(value) ? value : 0;
}

export const sheet = defineComponent({
  name: "sheet",
  props: sheetProps,
  setup(context: SetupContext<typeof sheetProps>) {
    const { props } = context;

    let panel: HTMLElement | undefined;
    /** The body scroll region the view rendered (setupDialog's `body` seam). */
    let body: HTMLElement | undefined;
    let controls: DialogControls | undefined;
    let detents: readonly ResolvedDetent[] = [];
    /** The place the sheet is at, px. Between detents only while a gesture is live. */
    let extent = 0;
    /** The index of the resting detent, or -1 when the list resolved to nothing. */
    let resting = -1;
    /** The sheet's own size, measured once per open while no inline size is set. */
    let content = 0;
    let drag: DragState | undefined;
    let measured = false;

    const isReduced = (): boolean => props.peek().reducedMotion ?? prefersReducedMotion();

    const isOpen = (): boolean => controls?.isOpen() === true;

    /** Writes the current extent. `animate` is false while a finger owns it. */
    const applyExtent = (value: number, animate: boolean): void => {
      if (panel === undefined) {
        return;
      }
      const size = Math.max(0, value);
      if (vertical(props.peek().side)) {
        panel.style.height = size + "px";
      } else {
        panel.style.width = size + "px";
      }
      if (animate) {
        panel.removeAttribute("data-dragging");
        return;
      }
      panel.setAttribute("data-dragging", "");
    };

    /** The resting place's id, written where a stylesheet can select it. */
    const applyDetent = (): void => {
      if (panel === undefined) {
        return;
      }
      const restingDetent = detents[resting];
      if (restingDetent === undefined) {
        panel.removeAttribute("data-detent");
        return;
      }
      panel.setAttribute("data-detent", restingDetent.id);
    };

    /**
     * Resolves the places and puts the sheet on the one it opens at.
     *
     * The content measurement happens here and only here — before any inline size
     * exists — because the panel's scrollHeight while a height is set is the
     * height, not the content's. An unmeasurable panel (a server render, jsdom)
     * is treated as the container, which is the honest reading of "as big as the
     * space" and keeps a fraction a fraction.
     */
    const resolve = (): void => {
      const current = props.peek();
      const container = containerExtent(current.side);
      const natural = measured ? content : (panel?.scrollHeight ?? 0);
      content = natural > 0 ? natural : container;
      detents = resolveDetents(current.detents, { container, content });
      const wanted = Math.max(0, Math.floor(current.defaultDetent));
      resting = detents.length === 0 ? -1 : Math.min(wanted, detents.length - 1);
      extent = detents[resting]?.extent ?? 0;
      measured = true;
      applyDetent();
      applyExtent(extent, true);
    };

    /** Whether a finger may move this sheet at all. */
    const draggable = (): boolean =>
      sheetDraggable(detents, props.peek().dismissible !== false) && isOpen();

    /** The scroll body's own overflow, which the hand-off reasons about. */
    const scrollInput = (element: HTMLElement, delta: number, room: number) => ({
      scrollTop: element.scrollTop,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      delta,
      room,
      expandOnScroll: props.peek().expandOnScroll,
    });

    const onPointerDown = (event: Event): void => {
      if (!(event instanceof PointerEvent) || panel === undefined || drag !== undefined) {
        return;
      }
      // One gesture at a time, and never a right-click or a secondary pointer.
      if (event.isPrimary === false) {
        return;
      }
      if (event.pointerType === "mouse" && event.button !== 0) {
        return;
      }
      if (!draggable()) {
        return;
      }
      const current = props.peek();
      // The gesture starts from whatever the sheet is showing now, so a drag that
      // catches a settling sheet picks it up where the spring left it.
      const target = event.target;
      const scroll =
        body !== undefined && target instanceof Node && body.contains(target) ? body : undefined;
      drag = {
        pointerId: event.pointerId,
        side: current.side,
        startX: event.clientX,
        startY: event.clientY,
        from: extent,
        origin: resting,
        scroll,
        travel: 0,
        time: event.timeStamp,
        velocity: 0,
      };
      try {
        panel.setPointerCapture(event.pointerId);
      } catch {
        // No active pointer to capture (a synthetic event); the panel's own
        // listeners still see the gesture.
      }
    };

    const onPointerMove = (event: Event): void => {
      if (!(event instanceof PointerEvent) || drag === undefined) {
        return;
      }
      if (event.pointerId !== drag.pointerId) {
        return;
      }
      const total = dragTravel(drag.side, {
        x: event.clientX - drag.startX,
        y: event.clientY - drag.startY,
      });
      const delta = total - drag.travel;
      const elapsed = event.timeStamp - drag.time;
      const velocity = elapsed > 0 ? delta / elapsed : drag.velocity;
      drag = { ...drag, travel: total, time: event.timeStamp, velocity };
      if (delta === 0) {
        return;
      }
      if (drag.scroll !== undefined) {
        // The body scrolls back to its top first; only the pull past that moves
        // the sheet. One event can be both, which is why the answer is a pair and
        // not one owner: scrollDelta goes to the body, extentDelta to the sheet.
        const largest = largestDetent(detents);
        const handoff = handoffScroll(scrollInput(drag.scroll, delta, Math.max(0, largest - extent)));
        if (handoff.scrollDelta !== 0) {
          drag.scroll.scrollTop += handoff.scrollDelta;
        }
        if (handoff.extentDelta !== 0) {
          extent = Math.max(0, extent + handoff.extentDelta);
          applyExtent(extent, false);
        }
        return;
      }
      extent = sheetExtent({
        detents,
        from: drag.from,
        travel: total,
        dismissible: props.peek().dismissible !== false,
      }).extent;
      applyExtent(extent, false);
    };

    /** What letting go does: close, settle on a place, or return to the origin. */
    const finish = (velocity: number): void => {
      if (drag === undefined) {
        return;
      }
      const current = props.peek();
      const started = drag.origin;
      drag = undefined;
      const decision = decideSheetRelease({
        detents,
        origin: started,
        extent,
        velocity,
        dismissible: current.dismissible !== false,
        distance: current.dismissDistance,
        flickVelocity: current.flickVelocity,
      });
      if (decision.action === "dismiss") {
        // The family's dismissal, not a second close path: `dismissible` is
        // respected, the machine moves once, and the host is told "drag". The
        // gesture is over, so the follow's markers go even though the sheet is
        // about to leave: an exiting panel that still looks dragged never settles.
        panel?.removeAttribute("data-dragging");
        controls?.dismiss("drag" as DialogDismissReason);
        return;
      }
      resting = decision.index;
      extent = decision.extent;
      applyDetent();
      applyExtent(extent, true);
      const settled = detents[resting];
      if (decision.index !== started && settled !== undefined) {
        current.onDetentChange?.(decision.index, settled.value);
      }
    };

    const onPointerUp = (event: Event): void => {
      if (!(event instanceof PointerEvent) || drag === undefined) {
        return;
      }
      if (event.pointerId !== drag.pointerId) {
        return;
      }
      const total = dragTravel(drag.side, {
        x: event.clientX - drag.startX,
        y: event.clientY - drag.startY,
      });
      const elapsed = event.timeStamp - drag.time;
      const last = total - drag.travel;
      // Positive toward closing, like the travel it is measured from. A pointer
      // that lifted where it last moved has no movement of its own, so the
      // release keeps the speed of the sample before it.
      const velocity = elapsed > 0 && last !== 0 ? last / elapsed : drag.velocity;
      try {
        panel?.releasePointerCapture(event.pointerId);
      } catch {
        // The capture was never taken; nothing to release.
      }
      finish(velocity);
    };

    const onPointerCancel = (event: Event): void => {
      if (!(event instanceof PointerEvent) || drag === undefined) {
        return;
      }
      if (event.pointerId !== drag.pointerId) {
        return;
      }
      // A cancelled gesture is not a release: the sheet returns to the place the
      // drag started from, and nothing is reported as a dismissal.
      const started = drag.origin;
      drag = undefined;
      if (started >= 0) {
        resting = started;
      }
      const restingDetent = detents[resting] ?? detents[0];
      extent = restingDetent?.extent ?? extent;
      applyDetent();
      applyExtent(extent, true);
    };

    // Stable identities: the renderer rebinds a listener only when the function
    // changes, so these survive every patch instead of being replaced per render.
    const listeners: Record<string, (event: Event) => void> = {
      pointerdown: onPointerDown,
      pointermove: onPointerMove,
      pointerup: onPointerUp,
      pointercancel: onPointerCancel,
    };

    // The body region's element, recorded once: the description's node is stable
    // across patches, so a stable ref is called on creation and on replacement
    // rather than on every render.
    const bodyRef = (element: Element | null): void => {
      body = element instanceof HTMLElement ? element : undefined;
    };

    const inner = setupDialog(context, {
      family: "sheet",
      // The sheet owns its header: the label is the visible title that names it,
      // and the description is the family's own supporting line.
      titled: true,
      reducedMotion: isReduced,
      panelAttrs(current: ResolvedProps<typeof sheetProps>): Record<string, AttrValue> {
        return {
          "data-side": current.side,
          "data-detent": detents[resting]?.id,
        };
      },
      body(_current, content, children) {
        // The scroll region: the content slot (the adapter's portal/adoption
        // target) and the host's children both live inside it, so the element the
        // hand-off reads is the element a pull scrolls, whichever way the host's
        // content arrived.
        return [
          {
            tag: "div",
            attrs: { "data-part": "body" },
            ref: bodyRef,
            children: [content, ...children],
          },
        ];
      },
      leading(current: ResolvedProps<typeof sheetProps>): readonly Child[] {
        // The grabber is the visible affordance of the drag, so it exists only
        // while a drag can do something: more than one place, or a way to close.
        // The count comes from the host's list until the places have been
        // measured, because the first render happens before the panel exists and
        // the affordance must not appear one patch late.
        const places = detents.length > 0 ? detents.length : current.detents.length;
        const movable = places > 0 && (places > 1 || current.dismissible !== false);
        if (!movable) {
          return [];
        }
        return [
          {
            tag: "button",
            attrs: {
              type: "button",
              tabindex: -1,
              "data-part": "handle",
              "data-slot": "sheet-grabber",
              "aria-label": current.handleLabel,
            },
            on: {
              click: () => {
                if (drag !== undefined) {
                  return;
                }
                controls?.dismiss("drag" as DialogDismissReason);
              },
            },
          },
        ];
      },
      actions(current, currentControls): readonly Child[] {
        // The one handle that reaches the family's machine.
        controls = currentControls;
        return [
          {
            tag: "button",
            attrs: {
              type: "button",
              "data-part": "close",
              "data-slot": "sheet-close",
              "aria-label": current.closeLabel,
            },
            on: {
              // A close request, not a dismissal: the visible way out works even
              // when Escape and outside presses are deferred, exactly as
              // alert-dialog's Cancel does.
              click: () => currentControls.close("close-press"),
            },
            children: ["\u00d7"],
          },
        ];
      },
      onReport(open, reason) {
        // Every close path reports once here: a dismissal, this component's own
        // button and an api call all arrive as one closed state with a reason.
        if (!open) {
          props.peek().onDismiss?.(reason);
        }
      },
    });

    return {
      // The family's slots are this component's: the content slot is the body's
      // adoption/portal target, and it is inside the body region the view built
      // from `body` above. Dropping it here would leave an adapter with nowhere
      // to put the host's nodes (the web adapter warns and leaves the markup
      // alone; the React adapter falls back to converting them to descriptions).
      ...(inner.slots !== undefined ? { slots: inner.slots } : {}),
      // `SetupResult` types `api` as optional so a stateless set up can omit it;
      // setupDialog always returns one, and the family's api is this component's
      // api unchanged.
      api: inner.api as DialogApi,
      view() {
        const description = inner.view();
        return {
          ...description,
          on: { ...description.on, ...listeners },
          ref: (element: Element | null) => {
            description.ref?.(element);
            if (!(element instanceof HTMLElement)) {
              return;
            }
            panel = element;
            const open = element.getAttribute("data-state") === "open";
            if (open && !measured) {
              // No inline size has been written yet, so scrollHeight is the
              // sheet's own size — the one "content" means.
              resolve();
              return;
            }
            if (!open && element.hasAttribute("hidden")) {
              // The exit is over: drop the measurement and the inline size so the
              // next open measures the content it now has.
              measured = false;
              content = 0;
              element.style.removeProperty("height");
              element.style.removeProperty("width");
              element.removeAttribute("data-dragging");
              return;
            }
            if (open) {
              applyDetent();
            }
          },
        };
      },
      mount(element: HTMLElement) {
        const cleanup = inner.mount?.(element);
        return () => {
          cleanup?.();
          drag = undefined;
          panel = undefined;
          body = undefined;
          measured = false;
          content = 0;
        };
      },
    };
  },
});
