import { useState, type CSSProperties, type JSX } from "react";
import { motion, useMotionValue, useMotionValueEvent } from "@bevelo/react-compat/motion";
import type { MotionValueFacade } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// Drag inside SVG, two coordinate stories at once — the Drag-svg and
// Drag-svg-viewbox examples from the motion repo.
//
// framer-motion wraps its mismatched-viewBox demo in
// MotionConfig transformPagePoint={transformViewBoxPoint(svgRef)} so pointer
// px become viewBox units before the drag math sees them. This bridge reads
// the ancestor <svg>'s viewBox itself: the drag keeps pointer truth in px and
// only the transform write converts into user units, so a translate lands
// under the pointer either way — no MotionConfig needed. The honest
// difference is units: dragConstraints here are pointer px (framer-motion's
// were viewBox units), so the viewBox panel's ±40-unit box is written as
// ±120px at this render scale.

const PANEL: CSSProperties = {
  border: "1px solid #334155",
  borderRadius: 12,
  padding: "14px 16px",
  background: "#0b1120",
};

const PANEL_LABEL: CSSProperties = {
  fontSize: 11,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "#64748b",
  marginBottom: 10,
};

const SVG_FRAME: CSSProperties = {
  display: "block",
  borderRadius: 10,
  background: "#020617",
  border: "1px dashed #1e293b",
};

/** The _dragX/_dragY pair plus the rounded readout a host would chart. */
function useDragReadout(): {
  dragX: MotionValueFacade<number>;
  dragY: MotionValueFacade<number>;
  readout: { x: number; y: number };
} {
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const [readout, setReadout] = useState({ x: 0, y: 0 });
  useMotionValueEvent(dragX, "change", (v) =>
    setReadout((s) => (s.x === v ? s : { ...s, x: v })),
  );
  useMotionValueEvent(dragY, "change", (v) =>
    setReadout((s) => (s.y === v ? s : { ...s, y: v })),
  );
  return { dragX, dragY, readout };
}

/** Grid lines every `step` viewBox units, so the unit space is visible. */
function Grid({ step, count }: { step: number; count: number }): JSX.Element {
  const lines: JSX.Element[] = [];
  for (let i = 1; i < count; i += 1) {
    const at = i * step;
    lines.push(
      <line key={"v" + String(i)} x1={at} y1={0} x2={at} y2={count * step} stroke="#1e293b" strokeWidth={0.5} />,
      <line key={"h" + String(i)} x1={0} y1={at} x2={count * step} y2={at} stroke="#1e293b" strokeWidth={0.5} />,
    );
  }
  return <g>{lines}</g>;
}

function Readout({ x, y }: { x: number; y: number }): JSX.Element {
  return (
    <div className="muted" style={{ fontSize: 12, marginTop: 8, fontVariantNumeric: "tabular-nums" }}>
      drag offset {Math.round(x * 10) / 10}, {Math.round(y * 10) / 10} px
    </div>
  );
}

/** Panel A — Drag-svg.tsx: viewBox and render are the same size, so px = units. */
function UnitsPanel(): JSX.Element {
  const { dragX, dragY, readout } = useDragReadout();
  return (
    <div style={PANEL} data-slot="sd-units">
      <div style={PANEL_LABEL}>Drag-svg · viewBox = pixels</div>
      <svg viewBox="0 0 200 200" style={{ ...SVG_FRAME, width: 200, height: 200 }}>
        <circle cx={100} cy={100} r={80} fill="none" stroke="#1e293b" strokeWidth={1} />
        <motion.circle
          data-slot="sd-circle-1to1"
          cx={150}
          cy={150}
          r={26}
          fill="#6366f1"
          drag
          dragConstraints={{ left: -70, right: 70, top: -70, bottom: 70 }}
          dragElastic={0.2}
          _dragX={dragX}
          _dragY={dragY}
          style={{ cursor: "grab" }}
        />
      </svg>
      <Readout x={readout.x} y={readout.y} />
      <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        viewBox and render are both 200, so one pointer px is one user unit — the drag
        should feel exactly like an HTML box. The dashed ring is the constraint box.
      </div>
    </div>
  );
}

/** Panel B — Drag-svg-viewbox.tsx: 100 units drawn across 300 px. */
function ViewBoxPanel(): JSX.Element {
  const { dragX, dragY, readout } = useDragReadout();
  return (
    <div style={PANEL} data-slot="sd-viewbox">
      <div style={PANEL_LABEL}>Drag-svg-viewbox · 100 units → 300 px</div>
      <svg viewBox="0 0 100 100" style={{ ...SVG_FRAME, width: 300, height: 300 }}>
        <Grid step={10} count={10} />
        <circle cx={50} cy={50} r={34} fill="none" stroke="#1e293b" strokeWidth={0.6} />
        <motion.circle
          data-slot="sd-circle-vb"
          cx={50}
          cy={50}
          r={9}
          fill="#22d3ee"
          drag
          dragConstraints={{ left: -120, right: 120, top: -120, bottom: 120 }}
          dragElastic={0.1}
          _dragX={dragX}
          _dragY={dragY}
          style={{ cursor: "grab" }}
        />
      </svg>
      <Readout x={readout.x} y={readout.y} />
      <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        100 viewBox units drawn across 300 px: the translate the drag writes is in user
        units, so the circle stays glued to the pointer instead of running 3× ahead. The
        reference reached the same place through transformViewBoxPoint; the grid is in
        units, so watch the spacing stay even as the circle moves.
      </div>
    </div>
  );
}

function Demo(): JSX.Element {
  return (
    <div data-example="compat-svg-drag">
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: 12,
        }}
      >
        <UnitsPanel />
        <ViewBoxPanel />
      </div>

      <p className="muted">
        <code>motion.circle drag</code> works on SVG children: pointer deltas stay in client px
        and the transform write scales them into viewBox units, so the element tracks the
        pointer at any render size. <code>dragConstraints</code> bounds are px here — the
        viewBox panel's ±120px is framer-motion's ±40 units at 3 px/unit — and{" "}
        <code>_dragX/_dragY</code> report the constrained px offset for readouts.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-svg-drag",
  group: "compat",
  title: "Dragging inside SVG viewBoxes",
  blurb:
    "motion.circle drag on two SVGs: one where viewBox units equal pixels, one where 100 units render at 300px — pointer travel converts into user units either way (Drag-svg, Drag-svg-viewbox).",
  tryThis: [
    "Drag the indigo circle in the left SVG — it should track the pointer 1:1",
    "Drag the cyan circle in the right SVG — same 1:1 tracking even though the viewBox is 3× smaller than the render",
    "Push past the dashed ring: dragElastic gives a little overshoot, then it settles back inside",
  ],
  uses: [
    "motion.circle with drag",
    "viewBox unit scaling (no transformViewBoxPoint needed)",
    "dragConstraints in pointer px",
    "dragElastic",
    "_dragX/_dragY readouts",
    "useMotionValueEvent",
  ],
  Component: Demo,
};
