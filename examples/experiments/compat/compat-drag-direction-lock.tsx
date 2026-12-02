import { useState, type JSX } from "react";
import { motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// Drag.tsx from the motion repo: dragDirectionLock picks the drag's axis on the
// first decisive travel and onDirectionLock reports it, so the demo can light
// the winning axis's line while the drag is still live. The box is pinned at
// its origin — dragConstraints all zeros — and dragElastic 0.2 lets it follow
// at a fifth of pointer speed, so the rubber band is the thing you feel.
// Releasing throws it into the bounds' bounce spring (dragTransition's
// bounceStiffness/bounceDamping) and it snaps back to centre.
//
// Faithful to the source now that the bridge's elastic mixes overshoot like
// framer-motion (elastic 1 = free drag) instead of saturating at a pixel cap.

function Demo(): JSX.Element {
  const [activeDirection, setActiveDirection] = useState<"x" | "y" | null>(null);

  return (
    <div data-example="compat-drag-direction-lock" style={stage}>
      <Line direction="x" activeDirection={activeDirection} />
      <Line direction="y" activeDirection={activeDirection} />
      <motion.div
        drag
        dragDirectionLock
        onDirectionLock={(direction) => setActiveDirection(direction)}
        onDragEnd={() => setActiveDirection(null)}
        dragConstraints={{ top: 0, right: 0, bottom: 0, left: 0 }}
        dragElastic={0.2}
        dragTransition={{ bounceStiffness: 500, bounceDamping: 15 }}
        whileDrag={{ cursor: "grabbing" }}
        style={box}
      />
    </div>
  );
}

function Line({
  direction,
  activeDirection,
}: {
  direction: "x" | "y";
  activeDirection: "x" | "y" | null;
}): JSX.Element {
  return (
    <motion.div
      initial={false}
      animate={{ opacity: activeDirection === direction ? 1 : 0.3 }}
      transition={{ duration: 0.1 }}
      style={{ ...line, rotate: direction === "y" ? "90deg" : "0deg" }}
    />
  );
}

const stage: React.CSSProperties = {
  position: "relative",
  width: 360,
  height: 360,
  margin: "0 auto",
};

const box: React.CSSProperties = {
  width: 52,
  height: 52,
  border: "1px solid var(--ink)",
  background: "color-mix(in oklab, var(--ink) 12%, transparent)",
  position: "absolute",
  left: "50%",
  top: "50%",
  marginLeft: -26,
  marginTop: -26,
};

const line: React.CSSProperties = {
  width: 300,
  height: 1,
  borderTop: "1px dashed var(--ink)",
  position: "absolute",
  left: "50%",
  top: "50%",
  marginLeft: -150,
};

export const experiment: Experiment = {
  id: "compat-drag-direction-lock",
  group: "compat",
  title: "Drag with a direction lock",
  blurb:
    "The motion repo's Drag example: dragDirectionLock picks the axis on first decisive travel and onDirectionLock lights the winning line (Drag).",
  tryThis: [
    "Press the card and drag mostly sideways: the horizontal line brightens and the box follows at a fifth of pointer speed",
    "Try mostly vertical: the vertical line wins instead — the lock is decided once per drag",
    "Let go: the throw rebounds off the pinned bounds and the box springs back to centre",
  ],
  uses: [
    "drag + dragDirectionLock",
    "onDirectionLock → setState",
    "onDragEnd",
    "dragConstraints pinned bounds",
    "dragElastic overshoot fraction",
    "dragTransition bounceStiffness/bounceDamping",
    "dragMomentum (default on)",
    "whileDrag",
  ],
  Component: Demo,
};
