import { useRef, useState, type JSX } from "react";
import { motion } from "@bevelo/react-compat/motion";
import type { LayoutSnapshot } from "@bevelo/motion";
import type { Experiment } from "../types";

// Drag-SharedLayout.tsx from the motion repo: a draggable box tagged with a
// shared layoutId; drag it across the midpoint and it "becomes" the other
// half's element — the box un-mounts on one side and mounts on the other,
// and the layoutId registry hands it the box it left so the arrival inverts
// from there (plus framer-motion's cross-fade, which this bridge does paint).
//
// Two adaptations the bridge forces, stated because they change the mechanism:
//   - The source flips on onLayoutMeasure (= onProjectionUpdate), which fires
//     continuously through the drag. This bridge's onLayoutMeasure fires on
//     React commits only — a drag commits nothing — so the crossing check
//     reads the live bounding rect inside onDrag instead: same trigger
//     (mid-drag, while the pointer is still down), different instrument. The
//     callback stays on the element as the measured-box readout.
//   - The source's dragConstraints={{top:0,left:0,right:0,bottom:0}} +
//     dragElastic={1} was framer-motion's way of saying "free drag": elastic 1
//     passes overshoot through untouched. The drag here is simply
//     unconstrained — the demo's point is the hand-off, not the constraint
//     maths.
//   - After the flip the pointer is still down but the new element was never
//     pressed, so the drag ends with the swap — re-press to bring it back,
//     which is also what framer-motion does.

function fmt(rect: LayoutSnapshot["rect"]): string {
  return (
    Math.round(rect.x) +
    "," +
    Math.round(rect.y) +
    " " +
    Math.round(rect.width) +
    "×" +
    Math.round(rect.height)
  );
}

interface TargetProps {
  readonly side: "left" | "right";
  readonly stage: { readonly current: HTMLElement | null };
  readonly onCross: () => void;
  readonly onMeasure: (snapshot: LayoutSnapshot) => void;
}

function Target({ side, stage, onCross, onMeasure }: TargetProps): JSX.Element {
  const dragRef = useRef<HTMLDivElement | null>(null);
  // Runs on every drag move: the transform is already written when onDrag
  // fires, so the rect is the box's live position. Crossing the stage's
  // vertical midpoint hands the layoutId to the other half.
  const check = (): void => {
    const box = dragRef.current?.getBoundingClientRect();
    const bounds = stage.current?.getBoundingClientRect();
    if (box === undefined || bounds === undefined) return;
    const boxMid = box.left + box.width / 2;
    const stageMid = bounds.left + bounds.width / 2;
    if (side === "left" ? boxMid > stageMid : boxMid < stageMid) onCross();
  };
  return (
    <motion.div
      style={{
        background: "rgba(255, 255, 255, 0.06)",
        width: 100,
        height: 100,
        borderRadius: 20,
      }}
    >
      <motion.div
        ref={dragRef}
        drag
        layoutId="dsl-a"
        onDrag={check}
        onLayoutMeasure={onMeasure}
        style={{
          background: "#e2e8f0",
          width: 100,
          height: 100,
          borderRadius: 20,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "grab",
        }}
      >
        <motion.div
          layoutId="dsl-dot"
          style={{ background: "#ec4899", width: 20, height: 20, borderRadius: 10 }}
        />
      </motion.div>
    </motion.div>
  );
}

function Demo(): JSX.Element {
  const [isLeft, setIsLeft] = useState(true);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);

  const onMeasure = (snapshot: LayoutSnapshot): void => {
    if (measureRef.current !== null) measureRef.current.textContent = fmt(snapshot.rect);
  };
  const flip = (): void => setIsLeft((v) => !v);

  return (
    <div data-example="compat-drag-shared-layout">
      <div
        ref={stageRef}
        style={{
          display: "flex",
          height: 220,
          borderRadius: 12,
          border: "1px solid #334155",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "50%",
            height: "100%",
          }}
        >
          {isLeft && <Target side="left" stage={stageRef} onCross={flip} onMeasure={onMeasure} />}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "50%",
            height: "100%",
          }}
        >
          {!isLeft && <Target side="right" stage={stageRef} onCross={flip} onMeasure={onMeasure} />}
        </div>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        box <span ref={measureRef} />
      </div>
      <p className="muted">
        Drag the white card toward the centre line: the moment its middle crosses, the{" "}
        <code>layoutId</code> claim passes to the other half and the box FLIPs — and fades in —
        where it lands, dot included. Drag it back the same way. The measured-box readout updates
        on the commits the swap makes; the drag itself writes no commits, which is why the
        crossing check lives in <code>onDrag</code> here.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-drag-shared-layout",
  group: "compat",
  title: "Drag a box into its shared-layout twin",
  blurb:
    "The Drag-SharedLayout example: a draggable element tagged layoutId that crosses the midpoint un-mounts on one side and mounts on the other, inverting from the box it left (Drag-SharedLayout).",
  tryThis: [
    "Drag the white card right past the centre line while still holding: it swaps halves mid-drag and flies to its new seat",
    "Press and drag the card back left across the line to return it — each crossing re-uses the same layoutId claim",
    "Watch the measured-box readout: it reports the layout box on each commit the swap makes",
  ],
  uses: [
    "drag (unconstrained)",
    "layoutId shared-element hand-off across mounts",
    "nested layoutId (the dot)",
    "onDrag live-rect crossing check",
    "onLayoutMeasure → LayoutSnapshot",
    "shared-layout cross-fade",
  ],
  Component: Demo,
};
