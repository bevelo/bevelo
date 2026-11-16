// A drawer: a dialog anchored to an edge of the viewport. It is dialog.ts with
// a few extra props and panel attributes — the layer stack, dismissal, focus
// trap and focus restore are the shared implementation, not a copy.
//
// The size is written inline rather than as a class because it is a number from
// the host, not a design token: there is no fixed scale of drawer widths, and a
// stylesheet cannot select a value it was never given. The side decides which
// dimension the size means: a left/right drawer is as wide as `size`, a
// top/bottom drawer is as tall as it. `size` of 0 means "not set", which leaves
// the dimension to the host's stylesheet.
//
// Everything else is the family contract: role=dialog, modal by default, faint
// backdrop, Escape/outside-press dismissal through platform, initial focus per
// `initialFocus`, and focus restored to the trigger on close.
//
// ---------------------------------------------------------------------------
// Drag to dismiss
// ---------------------------------------------------------------------------
//
// A pointer drag on the panel *toward the drawer's own edge* moves the panel
// with the pointer and, on release, dismisses it. Three decisions are worth
// spelling out:
//
// 1. The gesture is recognised by @ui-kit/dnd's recogniser, which owns "how far
//    is far enough" for a swipe and how a release's velocity is measured. This
//    file only feeds it pointer samples taken from `event.timeStamp`, so no
//    clock is read here and a replay of the same samples decides the same way.
//    The follow transform is not taken from the recogniser: a recogniser reports
//    once a gesture *settles*, while the panel has to track every move, so the
//    offset is the pointer's own travel, clamped at 0 (the other way).
// 2. The dismissal itself is not a second close path. It calls the family's
//    `dismiss`, so it respects `dismissible`, goes through the machine and
//    reports `onOpenChange(false, "swipe")` exactly once, like Escape and an
//    outside press do. "swipe" is the reason this component adds to the family's
//    vocabulary; `DrawerDismissReason` is the widened type hosts see.
// 3. The transform is a DOM write, not a render. A pointer move must not rebuild
//    the description tree sixty times a second; the panel's `style` attribute
//    belongs to the size, and the transform is a separate inline property that
//    the follow loop writes directly and that is cleared on release, on cancel
//    and whenever a patch finds the panel closed.
//
// Reduced motion removes only the following — the panel does not chase the
// pointer — and keeps the decision on release: the gesture is still recognised,
// so a swipe past the threshold still dismisses. A drawer that swiped in
// `swipeToDismiss: false`, or a drawer that is not `dismissible`, ignores the
// drag entirely: no follow, no dismissal.
//
// @stable — follows semver.

import { createGestureRecognizer } from "@ui-kit/dnd";
import { defineComponent, prop } from "../component";
import type { ResolvedProps } from "../component";
import type { AttrValue, Child } from "../render";
import { dialogProps, setupDialog } from "./dialog";
import type { DialogApi, DialogControls, DialogDismissReason } from "./dialog";

/** The edges a drawer can be anchored to. */
export type DrawerSide = "top" | "right" | "bottom" | "left";

/** Why a drawer closed. The dialog family's reasons, plus the one a swipe adds. */
export type DrawerDismissReason = DialogDismissReason | "swipe";

/**
 * Velocity, in px/ms, at which a release counts as a fling: fast enough to close
 * without having travelled the distance threshold. It is the recogniser's own
 * `swipeVelocity` default and is passed to it below, so the two decisions read
 * the same number instead of agreeing by accident.
 */
const FLING_VELOCITY = 0.5;

/** Distance in px a release has to travel toward the edge before it dismisses. */
const DEFAULT_DISMISS_THRESHOLD = 96;

const drawerProps = {
  ...dialogProps,
  label: prop.text("Drawer"),
  /** The viewport edge the drawer is anchored to. */
  side: prop.choice(["top", "right", "bottom", "left"] as const, "right"),
  /** Length in px along the anchored edge's axis; 0 leaves it to the stylesheet. */
  size: prop.number(0),
  /** Whether a drag toward the anchored edge may dismiss the drawer. */
  swipeToDismiss: prop.boolean(true),
  /** The grabber's accessible name; only rendered while swiping is allowed. */
  handleLabel: prop.text("Drag to close"),
  /** The close button's accessible name. */
  closeLabel: prop.text("Close"),
  /** How far, in px, a release must have travelled toward the edge to dismiss. */
  dismissThreshold: prop.number(DEFAULT_DISMISS_THRESHOLD),
  /** The reduced-motion answer; omitted, the platform's media query decides. */
  reducedMotion: prop.data<boolean>(),
  /**
   * The family's change report, widened so `"swipe"` reaches the host as a type
   * rather than as a comment. A handler annotated with the narrower
   * `DialogDismissReason` is deliberately no longer assignable: this component
   * can report a reason that union does not contain, and a handler that cannot
   * name it is incomplete for a drawer.
   */
  onOpenChange: prop.fn<(open: boolean, reason: DrawerDismissReason) => void>(),
};

/** The one gesture in flight. Only the pointer that started it owns it. */
interface DragState {
  readonly pointerId: number;
  /** The side at pointerdown: a prop change mid-gesture must not move the goal. */
  readonly side: DrawerSide;
  readonly startX: number;
  readonly startY: number;
  /** The pointer's latest position. */
  x: number;
  y: number;
}

function axisOf(side: DrawerSide): "x" | "y" {
  return side === "left" || side === "right" ? "x" : "y";
}

/** Which way along the axis points at the drawer's edge: right/down are positive. */
function edgeSign(side: DrawerSide): 1 | -1 {
  return side === "left" || side === "top" ? -1 : 1;
}

/** How far the pointer has travelled toward the edge. Negative means away. */
function travelOf(drag: DragState): number {
  const along =
    axisOf(drag.side) === "x" ? drag.x - drag.startX : drag.y - drag.startY;
  return edgeSign(drag.side) * along;
}

/** The inline transform the panel shows for an offset of `offset` px. */
function transformOf(side: DrawerSide, offset: number): string {
  const signed = edgeSign(side) * offset;
  return axisOf(side) === "x"
    ? `translate(${signed}px, 0px)`
    : `translate(0px, ${signed}px)`;
}

/** The platform's reduced-motion answer, tolerating an environment without it. */
function prefersReducedMotion(): boolean {
  const query = globalThis.matchMedia;
  return typeof query === "function" && query("(prefers-reduced-motion: reduce)").matches;
}

export const drawer = defineComponent({
  name: "drawer",
  props: drawerProps,
  setup(context) {
    const { props } = context;

    // The recogniser stores no clock and no timer: samples carry their own time,
    // so a test can decide what "long" and "fast" mean by choosing timestamps.
    const recognizer = createGestureRecognizer({ swipeVelocity: FLING_VELOCITY });

    /** The family's controls, taken from the one hook that hands them out. */
    let controls: DialogControls | undefined;
    let panel: HTMLElement | undefined;
    let drag: DragState | undefined;
    // A press that travelled is a drag, and the click the browser fires after it
    // is not a second request to close: the grabber's click is suppressed once.
    let travelled = false;

    const isReduced = (): boolean => props.peek().reducedMotion ?? prefersReducedMotion();

    const isOpen = (): boolean =>
      controls !== undefined ? controls.isOpen() : panel !== undefined && !panel.hasAttribute("hidden");

    const threshold = (): number => {
      const requested = props.peek().dismissThreshold;
      return Number.isFinite(requested) ? Math.max(0, requested) : DEFAULT_DISMISS_THRESHOLD;
    };

    /** Writes the follow transform; reduced motion leaves the panel where it is. */
    const follow = (): void => {
      if (drag === undefined || panel === undefined) {
        return;
      }
      const offset = Math.max(0, travelOf(drag));
      if (offset === 0 || isReduced()) {
        // Removing rather than writing translate(0px) leaves no inline style and
        // keeps the panel at its rendered position for the next layout.
        panel.style.removeProperty("transform");
        return;
      }
      panel.style.transform = transformOf(drag.side, offset);
    };

    const clearFollow = (): void => {
      panel?.style.removeProperty("transform");
    };

    /** Feeds one sample to the recogniser, with the host's timestamp. */
    const feed = (type: "down" | "move" | "up" | "cancel", event: PointerEvent, pointers: number): void => {
      recognizer.handle({
        type,
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        time: event.timeStamp,
        pointers,
      });
    };

    const onPointerDown = (event: Event): void => {
      if (!(event instanceof PointerEvent) || panel === undefined) {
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
      const current = props.peek();
      if (!current.swipeToDismiss || !current.dismissible || !isOpen()) {
        return;
      }
      travelled = false;
      drag = {
        pointerId: event.pointerId,
        side: current.side,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
      };
      // A recogniser that reported on the previous press has reset itself when the
      // last pointer lifted; this is belt and braces for an interrupted gesture.
      recognizer.reset();
      feed("down", event, 1);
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
      drag.x = event.clientX;
      drag.y = event.clientY;
      feed("move", event, 1);
      follow();
    };

    /**
     * The release is the decision: past the threshold, or flung. The recogniser
     * says whether this was a swipe at all (and so whether the velocity is the
     * kind a release may act on); the distance is the drawer's own policy.
     */
    const onPointerUp = (event: Event): void => {
      if (!(event instanceof PointerEvent) || drag === undefined) {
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
      try {
        panel?.releasePointerCapture(event.pointerId);
      } catch {
        // The capture was never taken; nothing to release.
      }

      const axis = axisOf(finished.side);
      const sign = edgeSign(finished.side);
      const start = axis === "x" ? finished.startX : finished.startY;
      const end = axis === "x" ? event.clientX : event.clientY;
      const travel = sign * (end - start);
      const speed = settled === undefined ? 0 : sign * (axis === "x" ? settled.velocity.x : settled.velocity.y);
      // "Above" is strict, matching the recogniser's own velocity comparison: a
      // release exactly at the number is a drag, not a fling.
      const flung = settled?.kind === "swipe" && speed > FLING_VELOCITY;

      clearFollow();
      if (travel <= 0) {
        // The other way: the panel never left its edge, so there is nothing to
        // dismiss and the release is not a gesture this component acts on.
        return;
      }
      travelled = true;
      if (flung || travel >= threshold()) {
        // Same path as Escape: one report, `dismissible` respected, machine moved.
        controls?.dismiss("swipe" as DialogDismissReason);
      }
    };

    /**
     * A press on the grabber that travelled is the drag, not a second request:
     * the click the browser fires after a pointerup is suppressed once. A press
     * that did not travel is the same request made without a gesture, and takes
     * the same dismissal path so `dismissible` and the reported reason hold.
     */
    const onHandleClick = (): void => {
      const wasDrag = travelled;
      travelled = false;
      if (wasDrag || !isOpen()) {
        return;
      }
      // The same widening the release uses: "swipe" is this component's reason,
      // and the family's dismissal is the path that reports it.
      controls?.dismiss("swipe" as DialogDismissReason);
    };

    const onPointerCancel = (event: Event): void => {
      if (!(event instanceof PointerEvent) || drag === undefined) {
        return;
      }
      if (event.pointerId !== drag.pointerId) {
        return;
      }
      drag = undefined;
      feed("cancel", event, 0);
      recognizer.reset();
      clearFollow();
    };

    // Stable identities: the renderer rebinds a listener only when the function
    // changes, so these survive every patch instead of being replaced per render.
    const listeners: Record<string, (event: Event) => void> = {
      pointerdown: onPointerDown,
      pointermove: onPointerMove,
      pointerup: onPointerUp,
      pointercancel: onPointerCancel,
    };

    // Parts: the family renders the title and the description, and the drawer
    // adds the two controls a sheet needs of its own - the grabber (the pointer's
    // affordance for the swipe) and the close button (a visible way out that does
    // not depend on `dismissible`, like a dialog's own close). The panel is this
    // component's root (data-side and data-size describe it), so "panel" stays
    // unmarked.
    const inner = setupDialog(context, {
      family: "drawer",
      // The sheet owns its header: the label is the visible title that names it.
      titled: true,
      // One reduced-motion source for the whole drawer: the prop the host can pin,
      // else the platform's media query. It shortens the panel's and the
      // backdrop's exits to a frame, the same way it stops the swipe follow.
      reducedMotion: () => isReduced(),
      panelAttrs(current: ResolvedProps<typeof drawerProps>): Record<string, AttrValue> {
        const size = Number.isFinite(current.size) ? Math.max(0, current.size) : 0;
        const horizontal = current.side === "left" || current.side === "right";
        return {
          "data-side": current.side,
          "data-size": size,
          style: size > 0 ? `${horizontal ? "width" : "height"}: ${size}px` : undefined,
        };
      },
      leading(current): readonly Child[] {
        // The grabber is the visible affordance of the swipe, so it exists only
        // while swiping is allowed (the documented opt-in for this part). It is a
        // real button - a press without travel is a request to close - but it is
        // not a tab stop: a drawer opens onto its first field, never onto its
        // grip, and the close button beside the title is the keyboard's way out.
        if (!current.swipeToDismiss) {
          return [];
        }
        return [
          {
            tag: "button",
            attrs: {
              type: "button",
              tabindex: -1,
              "data-part": "handle",
              "data-slot": "drawer-handle",
              "aria-label": current.handleLabel,
            },
            on: { click: onHandleClick },
          },
        ];
      },
      actions(current, currentControls): readonly Child[] {
        // The controls are the only handle that reaches the family's machine; the
        // drawer picks them up here and renders its one action, the close button.
        controls = currentControls;
        return [
          {
            tag: "button",
            attrs: {
              type: "button",
              "data-part": "close",
              "data-slot": "drawer-close",
              "aria-label": current.closeLabel,
            },
            on: {
              // A close request, not a dismissal: the visible way out works even
              // when Escape and outside presses are deferred, exactly as
              // alert-dialog's Cancel does, and reports the same reason.
              click: () => currentControls.close("close-press"),
            },
            children: ["\u00d7"],
          },
        ];
      },
    });

    return {
      // `SetupResult` types `api` as optional so a stateless set up can omit it;
      // setupDialog always returns one, and the family's api is this component's
      // api unchanged.
      api: inner.api as DialogApi,
      view() {
        const description = inner.view();
        return {
          ...description,
          on: { ...description.on, ...listeners },
          // A fresh ref per render is called after the patch applied attributes,
          // which is the one moment "did this patch close the drawer" is readable.
          ref: (element: Element | null) => {
            // The family's ref mounts or unmounts the layer; it is the half that
            // knows about focus, backdrop and inertness.
            description.ref?.(element);
            if (!(element instanceof HTMLElement)) {
              // A patch detaches the *previous* ref before attaching the new one
              // (render.ts calls it with null), so this is not a close signal.
              return;
            }
            panel = element;
            if (element.getAttribute("data-state") !== "open") {
              clearFollow();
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
          recognizer.reset();
        };
      },
    };
  },
});
