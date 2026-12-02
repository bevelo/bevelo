import { useEffect, useRef, useState, type CSSProperties, type JSX } from "react";
import { motion, useMotionValue, useSpring } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// useSpring.tsx from the motion repo: three panels asking one question — what
// does a spring do to a value that is already moving? The drag panel springs
// the _dragX/_dragY readouts so the box trails the pointer; the pointer panel
// springs a target the window mousemove writes; the rerender panel is the
// control — the same follow through React state and animate(), so the three
// read as one comparison (values, imperative writes, renders).
//
// Adaptations the bridge forces, stated because they change the spelling:
//   - useSpring takes a facade SOURCE here, not a number: framer-motion's
//     useSpring(0).set(v) lands instantly on a facade — set() has no physics —
//     so the pointer panel keeps a target MotionValue and springs off it.
//   - The drag panel's useTransform(dragX, v => `${v}%`) produced a string
//     facade; useTransform here is numeric-only, so the springs chase the px
//     deltas directly. Same trailing read, honest units.
//   - useSpring's config is stiffness/damping/mass only; framer-motion's
//     restDelta/restSpeed live on transition bags, so the rerender panel's
//     animate() transition keeps them and the hook bags drop them.
//   - frame.postRender is not exported; the rerender panel batches with rAF,
//     the same after-paint slot.
//   - framer-motion's panels are fullscreen, so clientX IS the target. These
//     are gallery panels: both imperative panels measure against their own
//     box, which is what the source's offsetLeft math already did for one.

const HOOK_SPRING = { stiffness: 300, damping: 28 } as const;
const TRANSITION_SPRING = {
  stiffness: 300,
  damping: 28,
  restDelta: 0.00001,
  restSpeed: 0.00001,
} as const;

const PANEL: CSSProperties = {
  border: "1px solid #334155",
  borderRadius: 12,
  padding: "14px 16px",
  background: "#0b1120",
  flex: "1 1 220px",
  minWidth: 200,
};

const LABEL: CSSProperties = {
  fontSize: 11,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "#64748b",
  marginBottom: 10,
};

const TRACK: CSSProperties = {
  position: "relative",
  height: 150,
  borderRadius: 10,
  border: "1px dashed #334155",
  overflow: "hidden",
};

const BOX: CSSProperties = {
  position: "absolute",
  left: "50%",
  top: "50%",
  width: 64,
  height: 64,
  marginLeft: -32,
  marginTop: -32,
  borderRadius: 12,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  color: "#fff",
  fontSize: 11,
  cursor: "grab",
};

const NOTE: CSSProperties = { fontSize: 11, marginTop: 8 };

/** Panel A — DragExample: _dragX/_dragY feed springs that drive style.x/y. */
function DragPanel(): JSX.Element {
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const x = useSpring(dragX, HOOK_SPRING);
  const y = useSpring(dragY, HOOK_SPRING);
  return (
    <div style={PANEL} data-slot="us-drag">
      <div style={LABEL}>drag → _dragX/_dragY → useSpring → style</div>
      <div style={TRACK}>
        <motion.div
          drag
          dragMomentum={false}
          _dragX={dragX}
          _dragY={dragY}
          style={{ ...BOX, background: "#ef4444", x, y }}
        >
          drag
        </motion.div>
      </div>
      <div className="muted" style={NOTE}>
        The drag writes its travel into the facades; the springs chase them, so the box trails the
        pointer and keeps drifting after release.
      </div>
    </div>
  );
}

/** Panel B — MouseEventExample: window pointermove writes a target; a spring follows. */
function PointerPanel(): JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const targetX = useMotionValue(0);
  const targetY = useMotionValue(0);
  const x = useSpring(targetX, HOOK_SPRING);
  const y = useSpring(targetY, HOOK_SPRING);
  // framer-motion calls x.set() on the spring itself; a facade's set() lands
  // instantly, so the writes go to the target the spring is chasing.
  const onMove = useRef((event: MouseEvent) => {
    const el = ref.current;
    if (el === null) return;
    targetX.set(event.clientX - el.offsetLeft - el.offsetWidth / 2);
    targetY.set(event.clientY - el.offsetTop - el.offsetHeight / 2);
  });
  const start = (): void => window.addEventListener("pointermove", onMove.current);
  const stop = (): void => window.removeEventListener("pointermove", onMove.current);
  useEffect(
    () => () => window.removeEventListener("pointermove", onMove.current),
    [],
  );
  return (
    <div style={PANEL} data-slot="us-pointer">
      <div style={LABEL}>press + move → target MV → useSpring → style</div>
      <div style={TRACK}>
        <motion.div
          ref={ref}
          onTapStart={start}
          onTap={stop}
          onTapCancel={stop}
          style={{ ...BOX, background: "#eab308", x, y }}
        >
          press+move
        </motion.div>
      </div>
      <div className="muted" style={NOTE}>
        Hold and move the pointer: the box springs toward it from wherever it currently is —
        retargeting mid-flight is the spring's whole job.
      </div>
    </div>
  );
}

/** Panel C — RerenderExample: the same follow through state + animate(), the control. */
function RerenderPanel(): JSX.Element {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [{ x, y }, setMousePosition] = useState({ x: 0, y: 0 });
  const updateMousePosition = useRef((event: MouseEvent) => {
    // frame.postRender isn't exported here; rAF is the same after-paint slot.
    requestAnimationFrame(() => {
      const pad = padRef.current;
      if (pad === null) return;
      const rect = pad.getBoundingClientRect();
      setMousePosition({ x: event.clientX - rect.left, y: event.clientY - rect.top });
    });
  });
  const start = (): void => window.addEventListener("mousemove", updateMousePosition.current);
  const stop = (): void => window.removeEventListener("mousemove", updateMousePosition.current);
  useEffect(
    () => () => window.removeEventListener("mousemove", updateMousePosition.current),
    [],
  );
  return (
    <div style={PANEL} data-slot="us-rerender">
      <div style={LABEL}>press + move → setState → animate (the control)</div>
      <div style={TRACK} ref={padRef}>
        <motion.div
          animate={{ x, y }}
          transition={TRANSITION_SPRING}
          onTapStart={start}
          onTap={stop}
          onTapCancel={stop}
          style={{ ...BOX, background: "#22c55e" }}
        >
          rerender
        </motion.div>
      </div>
      <div className="muted" style={NOTE}>
        Identical motion through React state: every mousemove commits, and the spring transition
        chases the new target — the same answer, paid for in renders.
      </div>
    </div>
  );
}

function Demo(): JSX.Element {
  return (
    <div data-example="compat-use-spring">
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <DragPanel />
        <PointerPanel />
        <RerenderPanel />
      </div>
      <p className="muted">
        Three spellings of "follow a moving value on a spring": <code>_dragX/_dragY</code> readouts
        into <code>useSpring</code> facades in <code>style</code>, an imperative target written from a
        window listener, and plain state through <code>animate</code> — framer-motion's useSpring
        example with the value-graph parts translated to facades.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-use-spring",
  group: "compat",
  title: "Springs chasing moving values",
  blurb:
    "The useSpring example's three panels — drag readouts, an imperative pointer target, and the setState control — each following a moving value on a spring (useSpring).",
  tryThis: [
    "Drag the red box and release mid-motion: it trails the pointer on the spring, then keeps drifting to rest",
    "Press and hold the yellow box, then move the pointer around it: it chases the cursor and retargets mid-flight",
    "Do the same on the green box: identical motion, but every mousemove is a React commit feeding animate()",
  ],
  uses: [
    "useSpring (facade source + chase)",
    "useMotionValue",
    "_dragX/_dragY",
    "drag + dragMomentum={false}",
    "style MotionValue facades (x/y transform channels)",
    "onTapStart/onTap/onTapCancel",
    "animate + inferred spring transition (restDelta/restSpeed)",
    "requestAnimationFrame batching",
  ],
  Component: Demo,
};
