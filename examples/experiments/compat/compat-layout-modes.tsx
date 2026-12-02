import { useState, type JSX } from "react";
import { motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// layout="position" vs layout="size" vs layout — the
// Layout-Projection-scale-position / scale-size pair from the motion repo,
// reduced to what the bridge actually implements: a single-element FLIP
// measured against the previous commit, where "position" inverts only the
// translate, "size" only the scale, and `layout` does both. One toggle moves
// and resizes all three boxes at once so the modes can be compared side by
// side: the spacer above each box jumps instantly (empty space needs no
// animation), and the box's own content block changes height in the same
// commit — one FLIP per panel.

const PANELS = [
  {
    mode: true as const,
    slot: "lm-both",
    label: "layout",
    hint: "slides down AND grows — the whole inversion",
    accent: "#6366f1",
  },
  {
    mode: "position" as const,
    slot: "lm-position",
    label: 'layout="position"',
    hint: "slides to its new spot; the new height is already there",
    accent: "#22d3ee",
  },
  {
    mode: "size" as const,
    slot: "lm-size",
    label: 'layout="size"',
    hint: "grows from its top-left corner; the drop down is instant",
    accent: "#f59e0b",
  },
] as const;

function Demo(): JSX.Element {
  const [expanded, setExpanded] = useState(false);

  return (
    <div data-example="compat-layout-modes">
      <div className="row" data-slot="lm-controls">
        <button type="button" data-slot="lm-toggle" onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Collapse" : "Expand"}
        </button>
        <span className="muted">one commit moves the spacer and resizes the block in every panel</span>
      </div>

      <div
        data-slot="lm-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 14,
          marginTop: 16,
        }}
      >
        {PANELS.map((panel) => (
          <div key={panel.slot} data-slot={panel.slot}>
            <div style={{ fontSize: 12, fontWeight: 700, color: panel.accent }}>{panel.label}</div>
            <div className="muted" style={{ fontSize: 11, minHeight: 28 }}>{panel.hint}</div>
            {/* The spacer: empty layout space, so it snaps — only the box below
                is a motion component and only it FLIPs. */}
            <div style={{ height: expanded ? 44 : 10 }} />
            <motion.div
              layout={panel.mode}
              data-slot={panel.slot + "-box"}
              style={{
                background: "#1e293b",
                border: "1px solid #334155",
                borderLeft: "3px solid " + panel.accent,
                borderRadius: 12,
                padding: 10,
              }}
            >
              <div
                style={{
                  height: expanded ? 84 : 22,
                  borderRadius: 8,
                  background: "linear-gradient(135deg," + panel.accent + "33," + panel.accent + "11)",
                  border: "1px solid " + panel.accent + "55",
                }}
              />
            </motion.div>
          </div>
        ))}
      </div>

      <p className="muted">
        Expand: every box moves down and grows in the same commit. <code>layout</code> inverts
        translate and scale together; <code>layout=&quot;position&quot;</code> writes only the
        translate, so the box is already its new height while it slides;{" "}
        <code>layout=&quot;size&quot;</code> writes only the scale around the top-left corner, so
        the box is already at its new depth while it grows. The FLIP is measured against the
        previous commit, with local parent/position-child counter-scaling rather than a full projection tree.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-layout-modes",
  group: "compat",
  title: "layout: position, size, or both",
  blurb:
    'Three panels, one toggle: layout animates the whole box change, layout="position" only the slide, layout="size" only the grow — the Layout-Projection scale-position/size examples on the bridge\'s single-element FLIP.',
  tryThis: [
    "Expand once and watch all three: the cyan box slides at full height, the amber box drops then grows",
    "Collapse and compare — the inversion runs the same window backwards",
    "The violet box does both at once; that is plain layout=true",
  ],
  uses: ["layout", 'layout="position"', 'layout="size"', "single-element FLIP"],
  Component: Demo,
};
