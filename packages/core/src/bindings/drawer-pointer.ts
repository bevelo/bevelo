// The pointer driver of a drawer in sheet mode: one finger, or one mouse button,
// moves the panel along its axis and releases it.
//
// This module owns the gesture and nothing else. It turns pointer events into
// calls on a host, and the host, the engine, decides what a movement does to the
// panel: how much of it the panel takes, where it rests, and the velocity a
// release carries, which only the panel's own movement may set.
//
// Rules the driver keeps:
// - A mouse or pen press starts a drag after 4px of travel, a touch after 8px.
//   A press from a control never starts one, except the handle, which is passed
//   in as the accepting target.
// - A press that lands while the host is settling catches the panel. Released
//   without a drag, it is released through the host's normal decision; a movement
//   across the axis, or a cancel, sends it back.
// - A movement mostly across the axis is not the drawer's, and ends the press.
// - Only one pointer owns the gesture. A second pointer is ignored.
// - Mouse and pen drags capture the pointer. The click that ends a mouse drag is
//   swallowed, so releasing over a button does not press it. The swallow lasts
//   until the release's own task ends, so no later click is affected.
//
// Internal module: not a public subpath.

import type { SheetDirection } from "../foundation/popups";

/** The engine's side of the driver. */
export interface DrawerPointerHost {
  /** The edge the drawer is attached to. Read at each event, so a change takes effect. */
  readonly side: SheetDirection;
  /** Whether a press on this element may begin a drag. The handle is accepted even though it is a button. */
  accepts(target: Element): boolean;
  /**
   * Called on press, before any movement. Returns whether the press caught a
   * settle that was still running: the panel was moving and is now held where it is.
   */
  begin(time: number): boolean;
  /** Called once the press has become a drag. */
  started(): void;
  /** Finger travel since the last call, px, positive toward closing. The target is the element the press began on. */
  move(delta: number, target: Element, time: number): void;
  /** The release, at `time` in ms. The host reads its own velocity. */
  end(time: number): void;
  /** The gesture was interrupted, or a caught press moved across the axis. */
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
  readonly caught: boolean;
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

/** The nearest element from `target` up to and including `root` that scrolls along the given axis. */
export function scrollAreaOf(target: Element, root: Element, vertical: boolean): HTMLElement | null {
  let node: Element | null = target;
  while (node !== null) {
    if (node instanceof HTMLElement) {
      const style = getComputedStyle(node);
      const overflow = vertical ? style.overflowY : style.overflowX;
      const scrollable = vertical ? node.scrollHeight > node.clientHeight : node.scrollWidth > node.clientWidth;
      if ((overflow === "auto" || overflow === "scroll") && scrollable) {
        return node;
      }
    }
    node = node === root ? null : node.parentElement;
  }
  return null;
}

/**
 * Attaches the pointer driver to `root`, the panel. Returns the detach.
 *
 * The pointer listeners are passive, and the panel's `touch-action` (set by the
 * engine) keeps the browser from panning a touch that belongs to the drawer. The
 * touch listener that cancels a pan is the only non-passive one.
 */
export function attachPointerDriver(root: HTMLElement, host: DrawerPointerHost): PointerDriverDetach {
  const slop = host.slop ?? { mouse: MOUSE_SLOP, touch: TOUCH_SLOP };
  let press: Press | undefined;
  let swallowClick = false;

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
    swallowClick = false;
    press = {
      id: event.pointerId,
      type: event.pointerType,
      target,
      originX: event.clientX,
      originY: event.clientY,
      caught: host.begin(event.timeStamp),
      lastX: event.clientX,
      lastY: event.clientY,
      active: false,
      captured: false,
      slop: event.pointerType === "touch" ? slop.touch : slop.mouse,
    };
  };

  const onMove = (event: PointerEvent): void => {
    if (press === undefined || event.pointerId !== press.id) {
      return;
    }
    const current = press;
    const vertical = isVertical(host.side);
    const sign = closingSign(host.side);
    if (!current.active) {
      const travelled = Math.hypot(event.clientX - current.originX, event.clientY - current.originY);
      if (travelled < current.slop) {
        return;
      }
      const across = vertical ? event.clientX - current.originX : event.clientY - current.originY;
      const along = vertical ? event.clientY - current.originY : event.clientX - current.originX;
      if (Math.abs(across) > Math.abs(along)) {
        // Mostly across the axis: a horizontal pan in a vertical drawer is not the drawer's.
        press = undefined;
        if (current.caught) {
          host.cancel();
        }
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
    const step = (vertical ? event.clientY - current.lastY : event.clientX - current.lastX) * sign;
    current.lastX = event.clientX;
    current.lastY = event.clientY;
    if (step !== 0) {
      host.move(step, current.target, event.timeStamp);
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
      if (current.caught) {
        if (cancelled) {
          host.cancel();
        } else {
          host.end(event.timeStamp);
        }
      }
      return;
    }
    if (current.type === "mouse") {
      // The click that the release produces is part of the drag, not a press. It
      // is dispatched in this same task, so the flag ends with the task.
      swallowClick = true;
      setTimeout(() => {
        swallowClick = false;
      }, 0);
    }
    if (cancelled) {
      host.cancel();
    } else {
      host.end(event.timeStamp);
    }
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
  const onUp = (event: PointerEvent): void => finish(event, false);
  const onCancel = (event: PointerEvent): void => finish(event, true);

  root.addEventListener("touchmove", onTouchMove, { passive: false });
  root.addEventListener("pointerdown", onDown);
  root.addEventListener("pointermove", onMove);
  root.addEventListener("pointerup", onUp);
  root.addEventListener("pointercancel", onCancel);
  root.addEventListener("click", onClick, true);

  return () => {
    root.removeEventListener("touchmove", onTouchMove);
    root.removeEventListener("pointerdown", onDown);
    root.removeEventListener("pointermove", onMove);
    root.removeEventListener("pointerup", onUp);
    root.removeEventListener("pointercancel", onCancel);
    root.removeEventListener("click", onClick, true);
    press = undefined;
    swallowClick = false;
  };
}
