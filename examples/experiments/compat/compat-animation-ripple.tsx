import { useState, type JSX } from "react";
import { distance2D, motion, wrap } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// Animation-stagger-custom from the motion repo: a 10×10 grid where a click
// sends a wave outward — each cell's delay is its distance from the click,
// then it drops, shrinks and dims, pulsing forever (repeat: Infinity,
// repeatType: "reverse").
//
// framer-motion drives this with a per-cell useAnimation whose start()
// carries a transition object; per-call transition overrides remain refused.
// This demo therefore remounts the grid per click (key={generation}) and lets
// each cell's own transition prop carry the delay its distance earned — same wave,
// same infinite reverse pulse, without an imperative per-call policy bag.

const COUNT = 100;
const LEN = 10;
const MAX_DISTANCE = Math.hypot(LEN, LEN);
const STAGGER = 0.1;

const col = (index: number): number => wrap(0, LEN, index);
const row = (index: number): number => Math.floor(index / LEN);

interface RippleCell {
  readonly index: number;
  readonly delay: number;
  readonly scale: number;
  readonly lift: number;
  readonly opacity: number;
}

function Demo(): JSX.Element {
  const [center, setCenter] = useState({ x: LEN / 2, y: LEN / 2 });
  const [generation, setGeneration] = useState(0);

  // Every render recomputes the wave from the current centre: delay is the
  // distance, and the pose (scale/lift/opacity) is the source's normalized
  // distance curve — near cells shrink and drop, far cells barely move.
  const cells: RippleCell[] = Array.from({ length: COUNT }, (_, index) => {
    const d = distance2D({ x: col(index), y: row(index) }, center);
    const n = Math.max(d / MAX_DISTANCE, 0.05);
    return {
      index,
      delay: d * STAGGER,
      scale: Math.min(1, 0.2 + n),
      lift: Math.max(0, (0.5 - n) * 50),
      opacity: 0.5,
    };
  });

  const ripple = (index: number): void => {
    setCenter({ x: col(index), y: row(index) });
    setGeneration((g) => g + 1);
  };

  return (
    <div data-example="compat-animation-ripple">
      <div
        data-slot="rp-grid"
        key={generation}
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${LEN}, 1fr)`,
          gridTemplateRows: `repeat(${LEN}, 1fr)`,
          gap: 6,
          width: "min(340px, 100%)",
          aspectRatio: "1",
          margin: "0 auto",
        }}
      >
        {cells.map((cell) => (
          <motion.div
            key={cell.index}
            data-slot="rp-cell"
            initial={{ scale: 1, y: 0, opacity: 1 }}
            animate={{ scale: cell.scale, y: cell.lift, opacity: cell.opacity }}
            transition={{
              delay: cell.delay,
              duration: 0.5,
              ease: "easeInOut",
              repeat: Infinity,
              repeatType: "reverse",
            }}
            onClick={() => ripple(cell.index)}
            style={{
              borderRadius: "50%",
              background: "#475569",
              cursor: "pointer",
            }}
          />
        ))}
      </div>
      <p className="muted">
        Click a cell: the wave travels outward at <code>0.1s</code> per unit of{" "}
        <code>distance2D</code>, each cell easing to its distance-shaped pose, then pulsing
        back forever on <code>repeat: Infinity</code> + <code>repeatType: &quot;reverse&quot;</code>.
        The grid remounts per click (<code>key=&#123;generation&#125;</code>) because this demo
        varies each cell's delay by regeneration rather than an imperative per-call transition.
        Heads-up: the infinite repeat keeps the frame loop awake while this experiment is
        mounted.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-animation-ripple",
  group: "compat",
  title: "Distance-staggered ripple with infinite reverse",
  blurb:
    "Click a cell in the 10×10 grid: a wave delays outward by distance2D, then every cell pulses forever on repeat: Infinity + reverse — Animation-stagger-custom's shape.",
  tryThis: [
    "Click a corner cell, then a centre cell: the wave speed is identical, the pattern rotates",
    "Watch near cells shrink and drop while far cells hold — the pose is distance-shaped",
    "Every cell keeps pulsing after the wave passes: repeat Infinity, reverse",
    "Click the same cell twice: the generation remount replays the whole wave",
  ],
  uses: [
    "transition.delay per cell",
    "repeat: Infinity + repeatType: reverse",
    "duration + named ease on tween",
    "distance2D / wrap utilities",
    "key-remount to re-policy per click",
  ],
  Component: Demo,
};
