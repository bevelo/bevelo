// The spring drop animation: every moved item (the shifted siblings, and the carried ones
// from where the preview was painted) springs from its old rect to its new one through
// @bevelo/motion's flip. The only dnd module that loads motion, so a coordinator that
// snaps, or animates some other way, carries none of it.
//
// @experimental — may change in any minor release.

import type { SpringConfig } from "@bevelo/motion";
import { flip } from "@bevelo/motion/flip";
import { createSpringValue } from "@bevelo/motion/spring-value";
import { flipSettle } from "./settle";
import type { SettleStrategy } from "./settle";

/**
 * A settle strategy that springs every move to rest through `@bevelo/motion/flip`, one
 * spring for the batch so every item lands on the same frame. Reduced motion snaps at once.
 * A drag that starts during the spring cancels it, and every element gets its own inline
 * transform back.
 */
export function springSettle(spring?: SpringConfig): SettleStrategy {
  return flipSettle(({ moves, reducedMotion, frame, signal, translate, inverse }) => {
    if (reducedMotion) return Promise.resolve();
    if (inverse) {
      const run = flip(moves, { spring, frame });
      signal.addEventListener("abort", () => run.cancel(), { once: true });
      return run.finished;
    }
    // No inline transform to spring: each move's translate rides the channel, from the
    // full offset now (this write pass, so no frame shows the new layout) down to none.
    const paint = (rest: number): void => {
      for (const { el, from, to } of moves) {
        translate(el as HTMLElement, rest === 0 ? null : { x: (from.x - to.x) * rest, y: (from.y - to.y) * rest });
      }
    };
    paint(1);
    const progress = createSpringValue(0, { frame, spring, onUpdate: (p) => paint(1 - p) });
    signal.addEventListener("abort", () => progress.stop(), { once: true });
    return progress.to(1).then(() => paint(0));
  });
}
