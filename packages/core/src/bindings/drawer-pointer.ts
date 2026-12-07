// The pointer driver of a drawer in sheet mode: one finger, or one mouse button,
// moves the panel along its axis and releases it with a velocity.
//
// This module owns the gesture and nothing else. It turns pointer events into
// four calls on a host (begin, started, move, end, cancel) and the host, the
// engine, decides what a movement does to the panel. Which driver runs is the
// engine's choice; this is the only one in the first version, and the interface
// is what a second driver would implement.
//
// Rules the driver keeps:
// - A mouse or pen press starts a drag after 4px of travel, a touch after 8px.
//   A press from a control never starts one, except the handle, which is passed
//   in as the accepting target.
// - A movement mostly across the axis is not the drawer's, and ends the press.
// - Only one pointer owns the gesture. A second pointer is ignored.
// - Mouse and pen drags capture the pointer. A click that ends a mouse drag is
//   swallowed, so releasing over a button does not press it.
//
// Internal module: not a public subpath.

import { createVelocityTracker } from "@bevelo/runtime";
import type { PointerSignal } from "@bevelo/runtime";
import type { SheetDirection } from "../foundation/popups";

/** The engine's side of the driver. */
export interface DrawerPointerHost {
  /** The edge the drawer is attached to. */
  readonly side: SheetDirection;
  /** Whether a press on this element may begin a drag. The handle is accepted even though it is a button. */
  accepts(target: Element): boolean;
  /** Called on press, before any movement: the extent the drag starts from. */
  begin(): void;
  /** Called once the press has become a drag. */
  started(): void;
  /** Finger travel since the last call, px, positive toward closing. The target is the element the press began on. */
  move(delta: number, target: Element): void;
  /** The release, with its velocity in px/ms (positive toward closing) and the total travel, px. */
  end(velocity: number, travel: number): void;
  /** The gesture was interrupted. */
  cancel(): void;
  /** Pixels of travel before a press becomes a drag, per pointer type. Defaults to {@link MOUSE_SLOP} and {@link TOUCH_SLOP}. */
  readonly slop?: { readonly mouse: number; readonly touch: number };
}

/** Pixels of travel before a mouse or pen press becomes a drag. */
export const MOUSE_SLOP = 4;
/** Pixels of travel before a touch press becomes a drag. */
export const TOUCH_SLOP = 8;

/** The attachment: removes its listeners and releases any capture it holds. */
export type PointerDriverDetach = () => void;

interface Press {
  readonly id: number;
  readonly type: string;
  readonly target: Element;
  readonly originX: number;
  readonly originY: number;
  lastX: number;
  lastY: number;
  active: boolean;
  captured: boolean;
  readonly slop: number;
}

/** Closing sign along the axis: +1 when moving in the positive direction closes. */
function closingSign(side: SheetDirection): 1 | -1 {
  return side === "bottom" || side === "right" ? 1 : -1;
}

/** Whether the axis is vertical for a side. */
function isVertical(side: SheetDirection): boolean {
  return side === "bottom" || side === "top";
}

/** Whether the element, or an ancestor up to `root`, is a control a drag must not start from. */
export function isDragBlocked(target: Element, root: Element): boolean {
  const control = target.closest(
    'input, select, textarea, [contenteditable]:not([contenteditable="false"]), [data-drawer-no-drag]',
  );
  return control !== null && root.contains(control);
}

/** The nearest ancestor of `target`, inside `root`, that scrolls vertically or horizontally. */
export function scrollAreaOf(target: Element, root: Element, vertical: boolean): HTMLElement | null {
  let node: Element | null = target;
  while (node !== null && node !== root) {
    if (node instanceof HTMLElement) {
      const style = getComputedStyle(node);
      const overflow = vertical ? style.overflowY : style.overflowX;
      const scrollable = vertical ? node.scrollHeight > node.clientHeight : node.scrollWidth > node.clientWidth;
      if ((overflow === "auto" || overflow === "scroll") && scrollable) {
        return node;
      }
    }
    node = node.parentElement;
  }
  return null;
}

/**
 * Attaches the pointer driver to `root`, the panel. Returns the detach.
 *
 * The listeners are passive, and the panel's `touch-action` (set by the engine)
 * keeps the browser from panning a touch that belongs to the drawer.
 */
export function attachPointerDriver(root: HTMLElement, host: DrawerPointerHost): PointerDriverDetach {
  const vertical = isVertical(host.side);
  const sign = closingSign(host.side);
  const slop = host.slop ?? { mouse: MOUSE_SLOP, touch: TOUCH_SLOP };
  const tracker = createVelocityTracker();
  let press: Press | undefined;
  let swallowClick = false;

  const along = (x: number, y: number, origin: Press): number =>
    vertical ? y - origin.originY : x - origin.originX;
  const across = (x: number, y: number, origin: Press): number =>
    vertical ? x - origin.originX : y - origin.originY;

  const signal = (phase: PointerSignal["phase"], x: number, y: number, t: number, dx = 0, dy = 0): PointerSignal =>
    ({ phase, x, y, t, dx, dy }) as unknown as PointerSignal;

  const onDown = (event: PointerEvent): void => {
    if (press !== undefined || event.isPrimary === false) {
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    const target = event.target instanceof Element ? event.target : root;
    if (isDragBlocked(target, root) || !host.accepts(target)) {
      return;
    }
    press = {
      id: event.pointerId,
      type: event.pointerType,
      target,
      originX: event.clientX,
      originY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      active: false,
      captured: false,
      slop: event.pointerType === "touch" ? slop.touch : slop.mouse,
    };
    tracker(signal("press", event.clientX, event.clientY, event.timeStamp));
    host.begin();
  };

  const onMove = (event: PointerEvent): void => {
    if (press === undefined || event.pointerId !== press.id) {
      return;
    }
    const current = press;
    const dx = event.clientX - current.lastX;
    const dy = event.clientY - current.lastY;
    tracker(signal("move", event.clientX, event.clientY, event.timeStamp, dx, dy));
    if (!current.active) {
      const travelled = Math.hypot(event.clientX - current.originX, event.clientY - current.originY);
      if (travelled < current.slop) {
        return;
      }
      if (Math.abs(across(event.clientX, event.clientY, current)) > Math.abs(along(event.clientX, event.clientY, current))) {
        // Mostly across the axis: a horizontal pan in a vertical drawer is not the drawer's.
        press = undefined;
        return;
      }
      current.active = true;
      if (current.type !== "touch") {
        try {
          root.setPointerCapture(event.pointerId);
          current.captured = true;
        } catch {
          // A synthetic event has no active pointer to capture.
        }
      }
      host.started();
    }
    const step = (vertical ? dy : dx) * sign;
    current.lastX = event.clientX;
    current.lastY = event.clientY;
    if (step !== 0) {
      host.move(step, current.target);
    }
  };

  const finish = (event: PointerEvent, cancelled: boolean): void => {
    if (press === undefined || event.pointerId !== press.id) {
      return;
    }
    const current = press;
    press = undefined;
    if (current.captured) {
      try {
        root.releasePointerCapture(event.pointerId);
      } catch {
        // The capture was already released by the browser.
      }
    }
    if (!current.active) {
      return;
    }
    if (current.type === "mouse") {
      // The click that the release produces is part of the drag, not a press.
      swallowClick = true;
      queueMicrotask(() => {
        swallowClick = false;
      });
    }
    if (cancelled) {
      host.cancel();
      return;
    }
    // The tracker keeps the last movement's velocity while the finger rests, so
    // a release after a pause reads as a stop, and a flick reads as a flick.
    const point = tracker(signal("release", event.clientX, event.clientY, event.timeStamp));
    const velocity = sign * (vertical ? point.y : point.x);
    const travel = sign * (vertical ? event.clientY - current.originY : event.clientX - current.originX);
    host.end(Number.isFinite(velocity) ? velocity : 0, travel);
  };

  const onClick = (event: MouseEvent): void => {
    if (swallowClick) {
      swallowClick = false;
      event.stopPropagation();
      event.preventDefault();
    }
  };

  // A touch the drawer owns must not also pan the scroll area under it. The
  // browser pans on touchmove unless it is cancelled; the listener sits on the
  // panel, which every target inside it bubbles to, and not on the document.
  const onTouchMove = (event: TouchEvent): void => {
    if (press !== undefined && press.type === "touch" && press.active && event.cancelable) {
      event.preventDefault();
    }
  };
  root.addEventListener("touchmove", onTouchMove, { passive: false });

  root.addEventListener("pointerdown", onDown);
  root.addEventListener("pointermove", onMove);
  root.addEventListener("pointerup", (event) => finish(event, false));
  root.addEventListener("pointercancel", (event) => finish(event, true));
  root.addEventListener("click", onClick, true);

  return () => {
    root.removeEventListener("touchmove", onTouchMove);
    root.removeEventListener("pointerdown", onDown);
    root.removeEventListener("pointermove", onMove);
    root.removeEventListener("click", onClick, true);
    press = undefined;
    swallowClick = false;
  };
}
