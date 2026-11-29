// The pointer the UI is being used with, as a decision: a finger or a mouse, and
// whether it can hover at all. Every component that has to choose between "open on
// hover" and "open on tap" asks this question, and every one of them answers it in
// its own way — usually by testing one media query and treating the absence of an
// answer as a desktop.
//
// This module takes a snapshot of the four media features instead of reading them.
// That is the whole design: the browser's matchMedia is a DOM edge, and a pure
// function over booleans is testable without a browser, which is where the hybrid
// cases (a tablet with a trackpad, a laptop with a touch screen) actually get
// decided. The host reads (pointer: ...), (hover: ...), (any-pointer: ...) and
// (any-hover: ...) once and passes what it found; anything it cannot ask about is
// left out rather than passed as false, because "no" and "do not know" are
// different answers here.
//
// The two-way answer is coarse or fine rather than the four values the features
// have, because a UI branches on coarse or fine. A device with no pointer at all
// gets the fine answer and its hover flag stays honest: a keyboard-only user is not
// served by touch-sized hit targets.

/**
 * How precise a pointer is: a mouse or trackpad is fine, a finger is coarse, and
 * none is a device with no pointer at all.
 *
 * The same three values the media snapshot states, so this module re-exports that
 * declaration instead of writing a structural twin: two unions that agree today
 * drift apart the first time a fourth value appears, and a host passing one where
 * the other is expected would not be told.
 * @experimental
 */
import type { PointerPrecision } from "../platform/media";

// Re-exported because this module's public surface names it; the declaration itself lives with the
// media snapshot that produces the values.
export type { PointerPrecision };

/**
 * What a host read from the media features, with anything it could not ask about
 * left out.
 * @experimental
 */
export interface PointerSnapshot {
  /** (pointer: fine | coarse | none): the primary pointer. */
  readonly pointer?: PointerPrecision;
  /** (any-pointer: fine | coarse | none): the most precise pointer available. */
  readonly anyPointer?: PointerPrecision;
  /** (hover: hover): whether the primary pointer can hover. */
  readonly hover?: boolean;
  /** (any-hover: hover): whether any pointer can hover. */
  readonly anyHover?: boolean;
}

/**
 * The answer, with the tier that produced it.
 *
 * The tiers are exposed because they are not equivalent: a primary coarse pointer
 * with a fine any-pointer is a tablet with a trackpad, and a component that shows a
 * trackpad affordance to a touch-first user wants to know it guessed from the
 * secondary pointer rather than the primary one. "fallback" means the host could
 * not ask at all, which is the server render and the browser before hydration.
 * @experimental
 */
export interface PointerDecision {
  /** What the pointer features say, with the mouse assumption filled in. */
  readonly precision: PointerPrecision;
  /** The two-way answer a UI branches on: coarse gets touch-sized targets. */
  readonly kind: "fine" | "coarse";
  /** Whether hover is available: the primary pointer's answer, else any pointer's,
   * else the mouse assumption. */
  readonly hover: boolean;
  /** Which tier answered the precision question. */
  readonly source: "primary" | "any" | "fallback";
}

/**
 * The pointer decision for a snapshot.
 *
 * The primary pointer wins over any-pointer, because a hybrid device should keep
 * its touch behaviour while the finger is what is being used. When only any-pointer
 * is known the most precise pointer answers, which is the practical choice: a
 * device that has a mouse available can be used like a mouse.
 *
 * With nothing known, fine and hovering is the desktop assumption. It is the wrong
 * answer on a phone until the first read, but the other assumption is worse where
 * it is wrong: coarse on a desktop spends every mouse user's space on touch-sized
 * targets, while fine on a phone is wrong for one frame and then corrected by the
 * media query the host is already listening to. A host that cannot wait — a server
 * render with a request's client hints — passes that answer in as the snapshot.
 * @experimental
 */
export function decidePointer(snapshot: PointerSnapshot = {}): PointerDecision {
  const precision = snapshot.pointer ?? snapshot.anyPointer ?? "fine";
  const source =
    snapshot.pointer !== undefined ? "primary" : snapshot.anyPointer !== undefined ? "any" : "fallback";
  return {
    precision,
    kind: precision === "coarse" ? "coarse" : "fine",
    hover: snapshot.hover ?? snapshot.anyHover ?? true,
    source,
  };
}
