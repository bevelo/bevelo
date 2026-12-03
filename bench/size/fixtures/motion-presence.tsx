// A sheet that springs in and out on motion/react the way a production app uses it: AnimatePresence,
// motion.div, a spring transition, useReducedMotion, and an imperative animate call.

import type { JSX } from "react";
import { AnimatePresence, animate, motion, useReducedMotion } from "motion/react";

const spring = { type: "spring", stiffness: 420, damping: 32 } as const;

export function Sheet({ open, badge }: { open: boolean; badge: HTMLElement | null }): JSX.Element {
  const reduced = useReducedMotion();
  function pulse(): void {
    if (badge !== null && !reduced) void animate(badge, { scale: [1, 1.2, 1] }, { duration: 0.3 });
  }
  return (
    <AnimatePresence initial={false} onExitComplete={pulse}>
      {open ? (
        <motion.div
          key="sheet"
          className="sheet"
          initial={{ opacity: 0, y: reduced ? 0 : 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduced ? 0 : 24 }}
          transition={reduced ? { duration: 0 } : spring}
        />
      ) : null}
    </AnimatePresence>
  );
}
