import { useRef, useState, type JSX } from "react";
import {
  motion,
  useCycle,
  useMotionValue,
  useMotionValueEvent,
  useMotionTemplate,
  useSpring,
  useTransform,
  useVelocity,
} from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// The value layer a framer-motion host expects: MotionValues in style, and the
// derived-value hooks chained off them. Nothing here re-renders per frame —
// the facades notify their subscribers and the stage/transform writer follows.

function Demo(): JSX.Element {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useSpring(x, { stiffness: 180, damping: 20 });
  const velocity = useVelocity(x);
  const [cycleIndex, cycle] = useCycle(0, 1, 2);
  const cycleValue = useMotionValue(0);
  const rotate = useTransform(cycleValue, (value) => [0, 120, 240][Math.round(value)] ?? 0);
  const background = useMotionTemplate`radial-gradient(circle at ${x}% ${y}%, #6366f1, #0f172a)`;
  const [readout, setReadout] = useState("0");
  const dragRef = useRef<HTMLDivElement | null>(null);

  useMotionValueEvent(x, "change", (value) => {
    setReadout(String(Math.round(value)));
  });

  return (
    <div data-example="compat-motion-values">
      <div
        className="pad"
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          x.set(((event.clientX - rect.left) / rect.width) * 100);
          y.set(((event.clientY - rect.top) / rect.height) * 100);
        }}
        onPointerLeave={() => { x.set(50); y.set(50); }}
        style={{ position: "relative", height: 220, borderRadius: 12, overflow: "hidden", cursor: "crosshair" }}
      >
        <motion.div
          ref={dragRef}
          data-slot="mv-orb"
          drag
          dragConstraints={{ relative: "parent" }}
          style={{
            position: "absolute",
            left: "10%",
            top: "10%",
            width: 72,
            height: 72,
            borderRadius: "50%",
            background,
            scale,
            rotate,
          }}
        />
        <div style={{ position: "absolute", bottom: 8, left: 12, color: "#cbd5e1", fontSize: 12 }}>
          x {readout} · velocity {Math.round(velocity.get())} · cycle {cycleIndex}
        </div>
      </div>
      <div className="row" data-slot="mv-controls">
        <button type="button" onClick={() => { const next = (cycleIndex + 1) % 3; cycleValue.set(next); cycle(); }}>Cycle the rotation</button>
        <button type="button" onClick={() => { x.set(0); y.set(0); }}>Centre the cursor</button>
      </div>
      <p className="muted">
        <code>useSpring(x)</code> chases the raw value, <code>useVelocity</code> differentiates
        it, <code>useTransform</code> maps the cycle index to degrees, and{" "}
        <code>useMotionTemplate</code> composes the gradient — all without a React render.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-motion-values",
  group: "compat",
  title: "MotionValues end to end",
  blurb:
    "Facades in style, springs chasing them, velocity and range transforms derived off them — the whole value layer with zero per-frame renders.",
  tryThis: [
    "Move the pointer across the pad: the orb's gradient follows through the template",
    "Drag the orb inside its parent: constraints are relative to the pad, not the page",
    "Cycle the rotation: the index maps through useTransform's range overload",
  ],
  uses: [
    "useMotionValue",
    "useSpring",
    "useVelocity",
    "useTransform",
    "useCycle",
    "useMotionTemplate",
    "useMotionValueEvent",
    "dragConstraints={{ relative: 'parent' }}",
  ],
  Component: Demo,
};
