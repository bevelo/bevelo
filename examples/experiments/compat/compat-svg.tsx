import { useState, type JSX } from "react";
import { motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// SVG through the compat layer: motion.circle / motion.path route to the
// engine's SVG stage by namespace, so attributes like r, cx, cy and pathLength
// animate as tracks — the same props an HTML motion.div takes.

function Demo(): JSX.Element {
  const [pulse, setPulse] = useState(false);
  const [drawn, setDrawn] = useState(false);

  return (
    <div data-example="compat-svg">
      <div className="row" data-slot="svg-controls">
        <button type="button" data-slot="svg-pulse" onClick={() => setPulse((v) => !v)}>
          {pulse ? "Rest" : "Pulse"}
        </button>
        <button type="button" data-slot="svg-draw" onClick={() => setDrawn((v) => !v)}>
          {drawn ? "Undraw" : "Draw path"}
        </button>
      </div>

      <svg
        data-slot="svg-canvas"
        viewBox="0 0 320 160"
        style={{ width: "100%", maxWidth: 480, display: "block", marginTop: 16 }}
      >
        {/* The circle's geometry is the animate target: r/cx/cy are SVG
            attributes the stage writes, not style properties. */}
        <motion.circle
          data-slot="svg-orb"
          cx={80}
          cy={80}
          r={20}
          fill="#6366f1"
          initial={{ opacity: 0.4, cx: 80, cy: 80, r: 20 }}
          animate={
            pulse
              ? { opacity: 1, cx: 240, cy: 80, r: 34 }
              : { opacity: 0.55, cx: 80, cy: 80, r: 20 }
          }
          transition={{ type: "spring", stiffness: 260, damping: 22 }}
        />
        <motion.circle
          data-slot="svg-ring"
          cx={80}
          cy={80}
          r={pulse ? 52 : 40}
          fill="none"
          stroke="#22d3ee"
          strokeWidth={3}
          animate={{ rotate: pulse ? 180 : 0 }}
          style={{ transformOrigin: "80px 80px" }}
          transition={{ duration: 0.9, ease: "easeInOut" }}
        />

        {/* pathLength is the draw-on channel: 0 hides the stroke, 1 reveals
            it — the same trick the motion repo's SVG examples use. */}
        <motion.path
          data-slot="svg-path"
          d="M 20 130 C 90 60, 150 160, 220 90 S 300 40, 310 120"
          fill="none"
          stroke="#f59e0b"
          strokeWidth={4}
          strokeLinecap="round"
          pathLength={drawn ? 1 : 0}
          transition={{ duration: 1.1, ease: "easeInOut" }}
        />
      </svg>

      <p className="muted">
        <code>motion.circle</code> and <code>motion.path</code> detect the SVG namespace and route to
        the SVG stage: <code>r</code>/<code>cx</code>/<code>cy</code> animate as attributes,
        <code> pathLength</code> drives the stroke draw, and <code>rotate</code> composes with the
        element's own transform origin.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-svg",
  group: "compat",
  title: "SVG elements through the motion proxy",
  blurb:
    "motion.circle / motion.path route to the SVG stage by namespace: geometry attributes, pathLength draw-on and transform-origin rotation all animate.",
  tryThis: [
    "Pulse: the orb travels and grows while the ring rotates around its own centre",
    "Draw path: the amber stroke reveals left to right via pathLength",
    "Notice r/cx/cy are attributes — the SVG stage writes them directly",
  ],
  uses: ["motion.circle", "motion.path", "SVG stage", "pathLength", "transformOrigin"],
  Component: Demo,
};
