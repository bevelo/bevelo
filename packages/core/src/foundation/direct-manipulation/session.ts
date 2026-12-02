// One gesture's life: idle, pending, active, ended. A manipulation session says
// whether the pointer is still deciding what it meant, whether the value is live,
// and what the value was before it started — because Escape, a lost pointer or the
// host disabling the control has to put the element back exactly where it was.
//
// The reference kit's pointer session is the same four phases, and so is this
// kit's own engine (@bevelo/dnd's pointer sensor): pending until the pointer
// travels past a threshold, a second finger ignored, active from then on. The
// difference is what is *in* the state. The engine's job is to turn device events
// into drag events, so it carries the pointer and knows nothing about a
// transform; this reducer's job is to hold a value, and it knows nothing about
// pointers beyond their id. Importing the engine here was rejected: a foundation
// module may not depend on a package, and a component that binds the two gets the
// threshold from one place and the value from the other.
//
// The value itself is always computed by the caller — by drag.ts, resize.ts or
// rotate.ts — and handed in with each event. The reducer never guesses how a
// pointer becomes a value, which is what lets the same session wrap a resize, a
// rotate, a pinch or a drag the foundation does not know about.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { isFinitePoint } from "./geometry";
import type { Point } from "./geometry";

/**
 * How far a pointer must travel before a press becomes a manipulation; the same
 * default as the engine's pointer sensor, so a component that binds both does not
 * see two different thresholds for one gesture.
 */
export const DEFAULT_SLOP = 4;

/** Where a gesture is. */
export type ManipulationPhase = "idle" | "pending" | "active" | "ended";

/** No gesture is in progress; the value is the caller's. */
export interface IdleSession<S> {
  readonly phase: "idle";
  readonly value: S;
}

/** A press is being watched; the manipulation has not started. */
export interface PendingSession<S> {
  readonly phase: "pending";
  /** The value the gesture began with, and the value a cancel restores. */
  readonly start: S;
  /** The value as rendered — still the start value: a press that has not travelled moves nothing. */
  readonly value: S;
  /** Where the press landed, in the caller's coordinates. */
  readonly origin: Point;
  /** The pointer that owns the gesture; other pointers are ignored. */
  readonly pointerId: number;
}

/** The pointer has travelled past the slop; moves now change the value. */
export interface ActiveSession<S> {
  readonly phase: "active";
  /** The value the gesture began with, and the value a cancel restores. */
  readonly start: S;
  /** The value as last reported by a move. */
  readonly value: S;
  /** Where the press landed, in the caller's coordinates. */
  readonly origin: Point;
  /** The pointer that owns the gesture; other pointers are ignored. */
  readonly pointerId: number;
}

/** The gesture is over. */
export interface EndedSession<S> {
  readonly phase: "ended";
  /** The value the gesture began with. */
  readonly start: S;
  /** The value it ended with: the last live value on a release, the start on a cancel. */
  readonly value: S;
  /** Whether the gesture ever became active, so a click can be told from a drag that moved nothing. */
  readonly activated: boolean;
  /** Whether it was taken away (a cancel) rather than finished (a release). */
  readonly cancelled: boolean;
}

/** One gesture, in whichever phase it is. */
export type ManipulationSession<S> =
  | IdleSession<S>
  | PendingSession<S>
  | ActiveSession<S>
  | EndedSession<S>;

/** What happened to the gesture. Values are the caller's own, already computed. */
export type ManipulationEvent<S> =
  | { readonly type: "press"; readonly pointerId: number; readonly at: Point; readonly value: S }
  | { readonly type: "move"; readonly pointerId: number; readonly at: Point; readonly value: S }
  | { readonly type: "release"; readonly pointerId: number }
  | { readonly type: "cancel"; readonly pointerId?: number };

/** How a session is read. */
export interface SessionOptions {
  /** Distance before a press becomes a manipulation; defaults to {@link DEFAULT_SLOP}. */
  readonly slop?: number;
}

/** A session with nothing in progress, holding a value. */
export function idleSession<S>(value: S): ManipulationSession<S> {
  return { phase: "idle", value };
}

/** The value as it should be rendered right now. */
export function sessionValue<S>(session: ManipulationSession<S>): S {
  return session.value;
}

/** Whether a gesture owns the value: pressed past the slop, or still deciding. */
export function isManipulating(session: { readonly phase: ManipulationPhase }): boolean {
  return session.phase === "pending" || session.phase === "active";
}

/** A usable slop: a negative or broken one falls back to the default rather than activating on the press. */
function slopOf(options: SessionOptions): number {
  const slop = options.slop ?? DEFAULT_SLOP;
  return Number.isFinite(slop) && slop >= 0 ? slop : DEFAULT_SLOP;
}

/**
 * The next state of a gesture.
 *
 * The rules that are decisions rather than bookkeeping:
 *
 * - A press that never travels leaves the value exactly as it was. The
 *   alternative — applying the pointer's delta from the first move — makes a
 *   click nudge an element by two pixels on every press, which is the bug the
 *   slop exists to prevent.
 * - Only the pointer that pressed can move, release or cancel the gesture. A
 *   second finger on a touch screen must not steer a resize the first one
 *   started; it is ignored until the gesture ends.
 * - A release reports the last live value; a cancel reports the start value. That
 *   is the whole point of keeping the start around: a cancel is a promise that the
 *   element goes back, and a rejected mode change or a lost pointer must be able
 *   to keep it.
 * - Everything after the end is ignored. A release arrives twice when a pointer
 *   capture is lost, and a second end must not undo the first one's outcome.
 */
export function reduceSession<S>(
  session: ManipulationSession<S>,
  event: ManipulationEvent<S>,
  options: SessionOptions = {},
): ManipulationSession<S> {
  switch (event.type) {
    case "press": {
      if (session.phase === "pending" || session.phase === "active") {
        return session;
      }
      // A press with no usable position cannot be measured against a slop, so it
      // is not a gesture: refusing it keeps the value where it is instead of
      // parking the element in a pending state nothing can finish.
      if (!isFinitePoint(event.at)) {
        return session;
      }
      return {
        phase: "pending",
        start: event.value,
        value: event.value,
        origin: event.at,
        pointerId: event.pointerId,
      };
    }
    case "move": {
      if (session.phase !== "pending" && session.phase !== "active") {
        return session;
      }
      if (event.pointerId !== session.pointerId || !isFinitePoint(event.at)) {
        return session;
      }
      if (session.phase === "active") {
        return { ...session, value: event.value };
      }
      const distance = Math.hypot(event.at.x - session.origin.x, event.at.y - session.origin.y);
      if (!(distance >= slopOf(options))) {
        return session;
      }
      return {
        phase: "active",
        start: session.start,
        value: event.value,
        origin: session.origin,
        pointerId: session.pointerId,
      };
    }
    case "release": {
      if (session.phase !== "pending" && session.phase !== "active") {
        return session;
      }
      if (event.pointerId !== session.pointerId) {
        return session;
      }
      return {
        phase: "ended",
        start: session.start,
        value: session.value,
        activated: session.phase === "active",
        cancelled: false,
      };
    }
    case "cancel": {
      if (session.phase !== "pending" && session.phase !== "active") {
        return session;
      }
      if (event.pointerId !== undefined && event.pointerId !== session.pointerId) {
        return session;
      }
      return {
        phase: "ended",
        start: session.start,
        value: session.start,
        activated: session.phase === "active",
        cancelled: true,
      };
    }
  }
}
