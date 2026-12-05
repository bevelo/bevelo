// Adapter-owned drag sessions: a press, the travel it covers, and its release.
//
// The pad sessions in ./pad answer "where inside this box is the pointer"; this
// module answers "how far has it moved since the press", which is what a
// gesture that drags something already placed needs. What crosses the boundary
// is one plain fact per move: the travel in CSS pixels.
//
// @stable — follows semver.

import type { PadPhase } from "./pad";

/** How far a drag has travelled from its press, in CSS pixels. */
export interface DragTravel {
  readonly dx: number;
  readonly dy: number;
}

interface Session {
  readonly pointerId: number;
  readonly button: number;
  readonly doc: Document;
  readonly from: { readonly x: number; readonly y: number };
  ended: boolean;
  last: DragTravel;
}

const NO_TRAVEL: DragTravel = { dx: 0, dy: 0 };

/**
 * Starts a drag from one opaque pointer input. Returns the session's ender when
 * the press was claimed, undefined when it was not (no pointer facts, a
 * non-primary press, or a press of another button).
 *
 * The session emits zero travel on the press, the travel so far on every move,
 * and the final travel on the release. The ender is idempotent; the caller
 * keeps it for unmounts that arrive mid-drag.
 */
export function startDragSession(
  input: unknown,
  emit: (travel: DragTravel, phase: PadPhase) => void,
): (() => void) | undefined {
  const raw = input as {
    pointerId?: unknown;
    clientX?: unknown;
    clientY?: unknown;
    button?: unknown;
    isPrimary?: unknown;
    target?: unknown;
    preventDefault?: () => void;
  } | null;
  if (
    raw === null ||
    typeof raw.pointerId !== "number" ||
    typeof raw.clientX !== "number" ||
    typeof raw.clientY !== "number"
  ) {
    return undefined;
  }
  if (raw.isPrimary === false) return undefined;
  const button = typeof raw.button === "number" ? raw.button : 0;
  if (button !== 0) return undefined;
  const target = raw.target;
  if (!(target instanceof Element)) return undefined;
  const doc = target.ownerDocument;

  const session: Session = {
    pointerId: raw.pointerId,
    button,
    doc,
    from: { x: raw.clientX, y: raw.clientY },
    ended: false,
    last: NO_TRAVEL,
  };

  const end = (): void => {
    if (session.ended) return;
    session.ended = true;
    doc.removeEventListener("pointermove", onMove, true);
    doc.removeEventListener("pointerup", onUp, true);
    doc.removeEventListener("pointercancel", onCancel, true);
    doc.removeEventListener("keydown", onKey, true);
    try {
      (target as HTMLElement).releasePointerCapture?.(session.pointerId);
    } catch {
      // Never captured, or the browser already released it.
    }
  };

  function factsOf(event: Event): { pointerId: number; clientX: number; clientY: number; button: number } | undefined {
    const e = event as PointerEvent;
    return typeof e.pointerId === "number" && typeof e.clientX === "number" && typeof e.clientY === "number"
      ? { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, button: typeof e.button === "number" ? e.button : 0 }
      : undefined;
  }

  function travelTo(clientX: number, clientY: number): DragTravel {
    return { dx: clientX - session.from.x, dy: clientY - session.from.y };
  }

  function onMove(event: Event): void {
    if (session.ended) return;
    const facts = factsOf(event);
    if (facts === undefined || facts.pointerId !== session.pointerId) return;
    session.last = travelTo(facts.clientX, facts.clientY);
    emit(session.last, "move");
  }

  function onUp(event: Event): void {
    if (session.ended) return;
    const facts = factsOf(event);
    if (facts === undefined || facts.pointerId !== session.pointerId) return;
    // An auxiliary button's release carries the same pointerId; only the
    // gesture button's up ends the session.
    if (facts.button !== session.button) return;
    session.last = travelTo(facts.clientX, facts.clientY);
    emit(session.last, "end");
    end();
  }

  function onCancel(event: Event): void {
    if (session.ended) return;
    const facts = factsOf(event);
    if (facts === undefined || facts.pointerId !== session.pointerId) return;
    emit(session.last, "cancel");
    end();
  }

  // Escape abandons a gesture wherever focus is, which a listener on the
  // pressed element would miss: a viewport the page drags is not focusable.
  function onKey(event: Event): void {
    if (session.ended) return;
    if ((event as KeyboardEvent).key !== "Escape") return;
    emit(session.last, "cancel");
    end();
  }

  doc.addEventListener("pointermove", onMove, true);
  doc.addEventListener("pointerup", onUp, true);
  doc.addEventListener("pointercancel", onCancel, true);
  doc.addEventListener("keydown", onKey, true);
  try {
    (target as HTMLElement).setPointerCapture?.(session.pointerId);
  } catch {
    // Synthetic input has no active pointer to capture.
  }
  raw.preventDefault?.();
  if (target instanceof HTMLElement) {
    target.focus();
  }
  emit(NO_TRAVEL, "press");
  return end;
}
