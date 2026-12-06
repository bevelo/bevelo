// Adapter-owned pad sessions: press-and-drag on a value surface.
//
// The primitive owns what a pad position means; this module owns everything
// only the DOM can know: resolving the pad element from the event target,
// measuring its box, capturing the pointer, and listening at the document for
// the rest of the gesture. What crosses the boundary back into the primitive
// is one plain fact per move: the position as fractions of the pad's box.
//
// @stable — follows semver.

/** A position inside a pad, each axis a fraction of the pad's box. */
export interface PadPoint {
  /** 0 at the left edge, 1 at the right. */
  readonly x: number;
  /** 0 at the top edge, 1 at the bottom. */
  readonly y: number;
}

/**
 * Where a gesture is: the press that started it, one of its moves, the release
 * that ended it, or a cancel. A caller that only tracks positions ignores it;
 * one that commits a value at the end of a gesture needs it.
 */
export type PadPhase = "press" | "move" | "end" | "cancel";

interface Session {
  readonly pad: Element;
  readonly pointerId: number;
  readonly button: number;
  readonly doc: Document;
  readonly emit: (point: PadPoint, phase: PadPhase) => void;
  ended: boolean;
  last: PadPoint;
}

/** The pads with a live session; one gesture per pad at a time. */
const activeSessions = new WeakMap<Element, Session>();

function pointIn(pad: Element, clientX: number, clientY: number): PadPoint {
  const rect = pad.getBoundingClientRect();
  const x = rect.width <= 0 ? 0 : Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  const y = rect.height <= 0 ? 0 : Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
  return { x, y };
}

/**
 * Starts a pad drag from one opaque pointer input. Returns the session's ender
 * when the press was claimed, undefined when it was not (no pointer facts, no
 * pad under the target, a non-primary press, or the pad is already dragged).
 *
 * The session emits the position on the press, on every move and on the
 * release, each with the phase it is in, and ends itself on the gesture
 * button's release or a cancel. The ender is idempotent; the caller keeps it
 * for unmounts that arrive mid-drag.
 */
export function startPadSession(
  input: unknown,
  padSelector: string,
  emit: (point: PadPoint, phase: PadPhase) => void,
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
  const found = target.closest(padSelector);
  if (found === null || activeSessions.has(found)) return undefined;
  const pad: Element = found;
  const doc = pad.ownerDocument;

  const session: Session = {
    pad,
    pointerId: raw.pointerId,
    button,
    doc,
    emit,
    ended: false,
    last: { x: 0, y: 0 },
  };

  const end = (): void => {
    if (session.ended) return;
    session.ended = true;
    doc.removeEventListener("pointermove", onMove, true);
    doc.removeEventListener("pointerup", onUp, true);
    doc.removeEventListener("pointercancel", onCancel, true);
    try {
      (pad as HTMLElement).releasePointerCapture?.(session.pointerId);
    } catch {
      // Never captured, or the browser already released it.
    }
    if (activeSessions.get(pad) === session) {
      activeSessions.delete(pad);
    }
  };

  function factsOf(event: Event): { pointerId: number; clientX: number; clientY: number; button: number } | undefined {
    const e = event as PointerEvent;
    return typeof e.pointerId === "number" && typeof e.clientX === "number" && typeof e.clientY === "number"
      ? { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, button: typeof e.button === "number" ? e.button : 0 }
      : undefined;
  }

  function onMove(event: Event): void {
    if (session.ended) return;
    const facts = factsOf(event);
    if (facts === undefined || facts.pointerId !== session.pointerId) return;
    session.last = pointIn(pad, facts.clientX, facts.clientY);
    session.emit(session.last, "move");
  }

  function onUp(event: Event): void {
    if (session.ended) return;
    const facts = factsOf(event);
    if (facts === undefined || facts.pointerId !== session.pointerId) return;
    // An auxiliary button's release carries the same pointerId; only the
    // gesture button's up ends the session.
    if (facts.button !== session.button) return;
    session.last = pointIn(pad, facts.clientX, facts.clientY);
    session.emit(session.last, "end");
    end();
  }

  function onCancel(event: Event): void {
    if (session.ended) return;
    const facts = factsOf(event);
    if (facts === undefined || facts.pointerId !== session.pointerId) return;
    session.emit(session.last, "cancel");
    end();
  }

  activeSessions.set(pad, session);
  doc.addEventListener("pointermove", onMove, true);
  doc.addEventListener("pointerup", onUp, true);
  doc.addEventListener("pointercancel", onCancel, true);
  try {
    (pad as HTMLElement).setPointerCapture?.(session.pointerId);
  } catch {
    // Synthetic input has no active pointer to capture.
  }
  raw.preventDefault?.();
  if (pad instanceof HTMLElement) {
    pad.focus();
  }
  session.last = pointIn(pad, raw.clientX, raw.clientY);
  emit(session.last, "press");
  return end;
}
