// The timed drop animation: every moved item runs from its old rect to its new one on the
// Web Animations API. No spring physics and no @bevelo/motion, so a board that wants its
// cards to glide into place pays a few hundred bytes for it.
//
// @experimental — may change in any minor release.

import { flipSettle, inverseOf } from "./settle";
import type { FlipSettleOptions, SettleStrategy } from "./settle";

/** What {@link animateSettle} accepts. */
export interface AnimateSettleOptions extends FlipSettleOptions {
  /** Milliseconds. Default: 200. */
  readonly duration?: number;
  /** A CSS easing. Default: `cubic-bezier(0.2, 0, 0, 1)`. */
  readonly easing?: string;
}

/**
 * A settle strategy that animates every move to rest with `Element.animate`, translate and
 * scale from the top-left corner, all on one timing so every item lands together. Reduced
 * motion snaps at once. A drag that starts during the animation cancels it.
 */
export function animateSettle({ duration = 200, easing = "cubic-bezier(0.2, 0, 0, 1)", ...flip }: AnimateSettleOptions = {}): SettleStrategy {
  return flipSettle(({ moves, reducedMotion, signal, scale }) => {
    // Snaps without the Web Animations API too (jsdom, old engines).
    if (reducedMotion || typeof moves[0]?.el.animate !== "function") return Promise.resolve();
    const runs = moves.map((move) => move.el.animate([{ transform: inverseOf(move, scale) }, { transform: "none" }], { duration, easing }));
    signal.addEventListener("abort", () => runs.forEach((run) => run.cancel()), { once: true });
    return Promise.all(runs.map((run) => run.finished));
  }, flip);
}
