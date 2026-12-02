// What every sortable binding does the same way, whatever it sorts: follow one
// pointer on the document, hold a press for an activation delay, run settle
// timers, watch the DOM only while a drag is live, give focus back after the
// host re-renders a dropped row, and follow the platform's reduced-motion
// answer unless the host gives its own. Internal to the bindings.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { trackPointerGesture } from "@bevelo/dom";
import { createEnvironment } from "@bevelo/runtime";

/** The pointer facts every sortable primitive takes. */
export interface PointerFacts {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly atTime: number;
  readonly button: number;
  readonly isPrimary: boolean;
  readonly pointerType: string;
}

export function pointerFacts(event: PointerEvent): PointerFacts {
  return {
    pointerId: event.pointerId,
    clientX: event.clientX,
    clientY: event.clientY,
    atTime: event.timeStamp,
    button: event.button,
    isPrimary: event.isPrimary,
    pointerType: event.pointerType,
  };
}

/** Whether an element belongs to this root rather than to a board nested inside it. */
export function ownedBy(root: HTMLElement, marker: string, element: Element | null): boolean {
  return element !== null && element.closest(marker) === root;
}

export function isDropKey(key: string): boolean {
  return key === " " || key === "Enter" || key === "Spacebar";
}

/** Timers a drop waits on before it settles; a new press clears them. */
export function createSettleTimers(settle: () => void): { schedule(afterMs: number): void; clear(): void } {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  return {
    schedule(afterMs) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        settle();
      }, afterMs);
      timers.add(timer);
    },
    clear() {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    },
  };
}

/** The handlers a pointer gesture reports to its binding. */
export interface GestureHandlers {
  /** Returns whether the move should prevent the platform's default. */
  move(facts: PointerFacts): boolean;
  up(facts: PointerFacts): void;
  cancel(facts: PointerFacts): void;
}

/**
 * Follows an accepted press on the document until release or cancel, holding
 * it for the activation delay. Listening on the row would lose the gesture the
 * moment a re-render or a virtual list removes that row.
 */
export function beginPointerGesture(
  row: HTMLElement,
  facts: PointerFacts,
  delayMs: number,
  handlers: GestureHandlers,
  last: () => { readonly x: number; readonly y: number },
): () => void {
  try {
    row.setPointerCapture?.(facts.pointerId);
  } catch {
    // A pointer that is no longer active has nothing to capture.
  }
  let hold: ReturnType<typeof setTimeout> | undefined = delayMs > 0
    ? setTimeout(() => {
        hold = undefined;
        handlers.move({ ...facts, atTime: facts.atTime + delayMs });
      }, delayMs)
    : undefined;
  const finish = (): void => {
    if (hold !== undefined) clearTimeout(hold);
    hold = undefined;
    try {
      if (row.isConnected) row.releasePointerCapture?.(facts.pointerId);
    } catch {
      // Already released by the platform.
    }
  };
  const stop = trackPointerGesture(row.ownerDocument, facts.pointerId, {
    move(event) {
      if (handlers.move(pointerFacts(event))) event.preventDefault();
    },
    up(event) {
      finish();
      handlers.up(pointerFacts(event));
    },
    cancel(event) {
      finish();
      const at = last();
      handlers.cancel(event === undefined
        ? { ...facts, clientX: at.x, clientY: at.y, atTime: performance.now() }
        : pointerFacts(event));
    },
  });
  return () => {
    stop();
    finish();
  };
}

/** Keeps a primitive's `reducedMotion` on the platform's answer while the host gives none. */
export function followReducedMotion(
  view: Window | null,
  current: () => boolean | undefined,
  hostValue: () => boolean | undefined,
  write: (reduced: boolean) => void,
): () => void {
  if (view === null) return () => {};
  const environment = createEnvironment(view);
  const follow = (): void => {
    if (hostValue() !== undefined) return;
    const reduced = environment.reducedMotion();
    if (current() !== reduced) write(reduced);
  };
  const stop = environment.onReducedMotionChange(follow);
  follow();
  return () => {
    stop();
    environment.dispose();
  };
}

/**
 * Observers only a live drag needs: rows mounted mid-drag (measured on the
 * next frame) and scrolls or resizes under a still pointer (measured at once).
 */
export function observeLiveDrag(root: HTMLElement, onMutation: () => void, onScroll: () => void): () => void {
  const view = root.ownerDocument.defaultView;
  if (view === null) return () => {};
  let frame: number | undefined;
  const observer = typeof MutationObserver === "undefined" ? undefined : new MutationObserver(() => {
    if (frame !== undefined) return;
    frame = view.requestAnimationFrame(() => {
      frame = undefined;
      onMutation();
    });
  });
  observer?.observe(root, { childList: true, subtree: true });
  view.addEventListener("scroll", onScroll, { capture: true, passive: true });
  view.addEventListener("resize", onScroll, { passive: true });
  return () => {
    observer?.disconnect();
    if (frame !== undefined) view.cancelAnimationFrame(frame);
    view.removeEventListener("scroll", onScroll, { capture: true });
    view.removeEventListener("resize", onScroll);
  };
}

/**
 * Gives focus to a row once the host has rendered it: a drop may re-parent or
 * re-create the row, so the element focused before the drop can be gone. Keeps
 * watching for a second, since a host may re-render more than once, and then
 * stops rather than watching forever.
 */
export function focusWhenRendered(
  root: HTMLElement,
  find: () => HTMLElement | undefined,
  ready: () => boolean,
  done: () => void,
): () => void {
  const document = root.ownerDocument;
  const view = document.defaultView;
  if (view === null || typeof MutationObserver === "undefined") return () => {};
  let stopped = false;
  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    observer.disconnect();
    view.cancelAnimationFrame(frame);
    for (const timer of retries) clearTimeout(timer);
    clearTimeout(timeout);
    done();
  };
  let given = false;
  // The first time the row exists it takes focus. After that, focus is given back
  // only when a re-render dropped it on the page, never taken from where the user
  // moved it.
  const attempt = (): void => {
    if (stopped || !ready()) return;
    const row = find();
    if (row === undefined) return;
    const focused = document.activeElement;
    if (focused === row) {
      given = true;
      return;
    }
    if (!given || focused === null || focused === document.body || !focused.isConnected) {
      given = true;
      row.focus();
    }
  };
  const observer = new MutationObserver(attempt);
  observer.observe(root, { childList: true, subtree: true });
  const frame = view.requestAnimationFrame(attempt);
  // A hidden page runs no frames, and a host may commit between two mutation
  // callbacks; timers retry regardless of either.
  const retries = [0, 50, 150].map((ms) => setTimeout(attempt, ms));
  const timeout = setTimeout(stop, 1000);
  return stop;
}
