// What every sortable binding does the same way, whatever it sorts: follow one
// pointer on the document, hold a press for an activation delay, run settle
// timers, watch the DOM only while a drag is live, give focus back after the
// host re-renders a dropped row, follow the platform's reduced-motion answer
// unless the host gives its own, scroll the edges under a pointer drag, and
// write the live region. Internal to the bindings.

import { createEnvironment, frameLoopOf, getTransformAgnosticClientRect, scrollParents, startAutoscroll } from "@bevelo/runtime";
import type { Rect, Scroller } from "@bevelo/runtime";
import { defaultAutoscroll } from "@bevelo/runtime/geometry";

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

/** Layout boxes rather than painted boxes, so a row's own drag transform does not move its slot. */
export function layoutRects(
  sources: readonly { readonly id: string; readonly element: Element }[],
): { readonly id: string; readonly rect: Rect }[] {
  return sources.map((source) => ({ id: source.id, rect: getTransformAgnosticClientRect(source.element) }));
}

/**
 * Writes a drag announcement into a live region. Two drops can produce the same
 * sentence, and a region ignores an unchanged text, so a repeat gains a
 * zero-width space a screen reader does not read.
 */
export function announce(live: HTMLElement, message: string): void {
  live.textContent = live.textContent === message ? message + "\u200B" : message;
}

/** The host's edge-scroll settings; omitted fields keep the runtime defaults (px and px/s). */
export type EdgeScrollSettings = boolean | { readonly threshold?: number; readonly maxSpeed?: number };

/**
 * Scrolls the scrollers around a pointer drag while the pointer is near their
 * edges: `targets` first (such as the container under the pointer), then the
 * dragged row's own scroll parents and the window. Holds the document's frame
 * loop awake until stopped.
 */
export function edgeScroll(
  element: HTMLElement,
  pointer: () => { readonly x: number; readonly y: number },
  settings: EdgeScrollSettings,
  targets: () => readonly Element[] = () => [],
): () => void {
  const frame = frameLoopOf(element.ownerDocument);
  const hold = frame.keepAlive();
  const custom = typeof settings === "object" ? settings : {};
  const stop = startAutoscroll({
    frame,
    pointer,
    policy: {
      threshold: custom.threshold ?? defaultAutoscroll.threshold,
      maxSpeed: custom.maxSpeed ?? defaultAutoscroll.maxSpeed,
    },
    scrollers: () => {
      const found = new Set<Scroller>();
      for (const target of targets()) for (const scroller of scrollParents(target, true)) found.add(scroller);
      for (const scroller of scrollParents(element)) found.add(scroller);
      return [...found];
    },
  });
  return () => {
    stop();
    hold();
  };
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
  const document = row.ownerDocument;
  const view = document.defaultView;
  let stopped = false;
  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    document.removeEventListener("pointermove", move, true);
    document.removeEventListener("pointerup", up, true);
    document.removeEventListener("pointercancel", cancel, true);
    document.removeEventListener("keydown", key, true);
    view?.removeEventListener("blur", blur);
  };
  const mine = (event: PointerEvent): boolean => !stopped && event.pointerId === facts.pointerId;
  const cancelled = (event: PointerEvent | undefined): void => {
    stop();
    finish();
    const at = last();
    handlers.cancel(event === undefined
      ? { ...facts, clientX: at.x, clientY: at.y, atTime: performance.now() }
      : pointerFacts(event));
  };
  // The document, not the row, follows the gesture: a re-render or a virtual list
  // can remove the row mid-drag, and its pointer capture goes with it.
  const move = (event: PointerEvent): void => {
    if (mine(event) && handlers.move(pointerFacts(event))) event.preventDefault();
  };
  const up = (event: PointerEvent): void => {
    if (!mine(event)) return;
    stop();
    finish();
    handlers.up(pointerFacts(event));
  };
  const cancel = (event: PointerEvent): void => {
    if (mine(event)) cancelled(event);
  };
  const key = (event: KeyboardEvent): void => {
    if (stopped || (event.key !== "Escape" && event.key !== "Esc")) return;
    event.preventDefault();
    cancelled(undefined);
  };
  const blur = (): void => {
    if (!stopped) cancelled(undefined);
  };
  document.addEventListener("pointermove", move, true);
  document.addEventListener("pointerup", up, true);
  document.addEventListener("pointercancel", cancel, true);
  document.addEventListener("keydown", key, true);
  view?.addEventListener("blur", blur);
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
