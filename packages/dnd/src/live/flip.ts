// The spring drop animation: every moved item (the shifted siblings, and the carried ones
// from where the preview was painted) springs from its old rect to its new one through
// @bevelo/motion's flip. The only dnd module that loads motion, so a coordinator that
// snaps, or animates some other way, carries none of it.
//
// @experimental — may change in any minor release.

import type { SpringConfig } from "@bevelo/motion";
import { flip } from "@bevelo/motion/flip";
import { flipSettle } from "./settle";
import type { SettleStrategy } from "./settle";

/**
 * A settle strategy that springs every move to rest through `@bevelo/motion/flip`, one
 * spring for the batch so every item lands on the same frame. Reduced motion snaps at once.
 * A drag that starts during the spring cancels it, and every element gets its own inline
 * transform back.
 */
export function springSettle(spring?: SpringConfig): SettleStrategy {
  return flipSettle(({ moves, reducedMotion, frame, signal }) => {
    if (reducedMotion || signal.aborted) return Promise.resolve();
    const run = flip(moves, { spring, frame });
    signal.addEventListener("abort", () => run.cancel(), { once: true });
    return run.finished;
  });
}
