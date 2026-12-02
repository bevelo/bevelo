import { useState, type CSSProperties, type JSX } from "react";
import { motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// The Animation-* value examples the bridge CAN express, gathered because they
// share one mechanism: values that are not plain numbers. A spring that
// repeats and reverses on a timetable (Animation-repeat-spring), a width that
// cycles px → % → calc() (Animation-between-value-types), and CSS function
// text — boxShadow and filter (Animation-boxShadow / Animation-filter). Text
// targets ride the value tracks: the string decomposes into numeric lanes and
// formats back each frame, so "5px 5px 50px #e2e8f0" travels to
// "5px 5px 5px #000" lane by lane.

const WIDTHS = ["0px", "100%", "calc(50% + 100px)"] as const;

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

function Demo(): JSX.Element {
  // Panel A: the spring's timetable — delay, two repeats, a rest gap, reverse.
  const [rep, setRep] = useState(0);
  // Panel B: the width cycle index into WIDTHS.
  const [widthIndex, setWidthIndex] = useState(0);
  const width = WIDTHS[widthIndex] ?? "0px";
  // Panels C and D: toggles.
  const [lifted, setLifted] = useState(false);
  const [dim, setDim] = useState(false);

  return (
    <div data-example="compat-animation-values">
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 12,
        }}
      >
        <div style={PANEL} data-slot="av-repeat">
          <div style={PANEL_LABEL}>spring · delay 0.8 · repeat 2 · reverse</div>
          <div style={{ position: "relative", height: 96 }}>
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 46,
                height: 2,
                background: "#1e293b",
              }}
            />
            <motion.div
              key={rep}
              data-slot="av-spring-box"
              initial={{ x: -80 }}
              animate={{ x: 80 }}
              transition={{
                type: "spring",
                delay: 0.8,
                repeat: 2,
                repeatDelay: 0.8,
                repeatType: "reverse",
              }}
              style={{
                position: "absolute",
                top: 30,
                left: "50%",
                width: 32,
                height: 32,
                marginLeft: -16,
                borderRadius: 9,
                background: "#6366f1",
              }}
            />
          </div>
          <button type="button" data-slot="av-replay" onClick={() => setRep((g) => g + 1)}>
            Replay
          </button>
        </div>

        <div style={PANEL} data-slot="av-width">
          <div style={PANEL_LABEL}>width: px → % → calc()</div>
          <div
            onClick={() => setWidthIndex((i) => (i + 1) % WIDTHS.length)}
            style={{
              height: 96,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <motion.div
              data-slot="av-width-bar"
              initial={false}
              animate={{ width }}
              transition={{ duration: 1.6, ease: "easeInOut" }}
              style={{
                height: 52,
                background: "#22d3ee",
                borderRadius: 10,
                cursor: "pointer",
              }}
            />
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            {width} — click the bar
          </div>
        </div>

        <div style={PANEL} data-slot="av-shadow">
          <div style={PANEL_LABEL}>boxShadow text</div>
          <div
            style={{
              height: 96,
              display: "grid",
              placeItems: "center",
            }}
          >
            <motion.div
              data-slot="av-shadow-box"
              onTap={() => setLifted((v) => !v)}
              animate={{
                boxShadow: lifted
                  ? "5px 5px 5px #000"
                  : "5px 5px 50px #e2e8f0",
              }}
              transition={{ duration: 1.2, ease: "easeInOut" }}
              style={{
                width: 72,
                height: 72,
                borderRadius: 14,
                background: "#1e293b",
                cursor: "pointer",
              }}
            />
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            tap to lift the shadow
          </div>
        </div>

        <div style={PANEL} data-slot="av-filter">
          <div style={PANEL_LABEL}>filter: brightness()</div>
          <div
            style={{
              height: 96,
              display: "grid",
              placeItems: "center",
            }}
          >
            <motion.div
              data-slot="av-filter-box"
              onTap={() => setDim((v) => !v)}
              animate={{ filter: dim ? "brightness(0.4)" : "brightness(1)" }}
              transition={{ duration: 0.9, ease: "easeInOut" }}
              style={{
                width: 72,
                height: 72,
                borderRadius: 14,
                background: "linear-gradient(135deg,#f59e0b,#ef4444)",
                cursor: "pointer",
              }}
            />
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            tap to dim
          </div>
        </div>
      </div>

      <p className="muted">
        Four small Animation-* examples, one mechanism:{" "}
        <code>repeat: 2</code> + <code>repeatDelay</code> + <code>repeatType: &quot;reverse&quot;</code>{" "}
        put a timetable on the spring (Replay remounts it — <code>key</code> is the honest
        replay); the width bar cycles <code>&quot;0px&quot; → &quot;100%&quot; → &quot;calc(50% + 100px)&quot;</code>{" "}
        as CSS text through the value lanes; boxShadow and <code>filter</code> interpolate as
        strings, lane by lane. <code>initial=&#123;false&#125;</code> starts the bar at its first
        target with no mount animation.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-animation-values",
  group: "compat",
  title: "Repetition timing and CSS text values",
  blurb:
    "A spring on a repeat/reverse timetable, a width cycling px→%→calc, and boxShadow/filter as interpolating text — the Animation-* value examples that fit the bridge.",
  tryThis: [
    "Replay the spring: three traversals with a rest gap between, reversing each rep",
    "Click the width bar: 0px → 100% → calc(50% + 100px), all as CSS text",
    "Tap the dark box: the 50px glow shrinks to 5px and the colour travels too",
    "Tap the gradient: brightness() eases between 1 and 0.4",
  ],
  uses: [
    "transition.delay / repeat / repeatDelay / repeatType: reverse",
    "spring with timing modifiers",
    "CSS text targets: mixed units, boxShadow, filter",
    "value tracks for non-numeric lanes",
    "initial={false}",
    "onTap gesture callback",
  ],
  Component: Demo,
};
