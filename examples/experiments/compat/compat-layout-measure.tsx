import { useRef, useState, type CSSProperties, type JSX } from "react";
import { motion } from "@bevelo/react-compat/motion";
import type { LayoutSnapshot } from "@bevelo/motion";
import type { Experiment } from "../types";

// Layout FLIP measured, not guessed — the Animation-layout-delay-children and
// Animation-layout-seperate-children examples from the motion repo, with the
// new onLayoutMeasure callback wired to a readout.
//
// Two honest notes the source cannot show:
//   - The FLIP itself is a fixed 180ms settle in this bridge; a `transition`
//     prop on a layout element still drives its animate targets (the parent's
//     borderRadius, the child's own tracks) but does not retime the box
//     inversion, so framer-motion's `delay: 0.5` on the avatar and the
//     per-property x/y map are carried over as written and simply do not
//     reach the flip.
//   - onLayoutMeasure is read into a DOM node, not React state: the callback
//     fires inside the pre-paint layout effect, and a setState there would
//     commit again while the inverted transform is still on the element —
//     the next measure would read the flipped box, not the layout box. The
//     snapshot is plain data, so writing it to the DOM directly is both safe
//     and the pattern the callback exists for.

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

const STAGE: CSSProperties = {
  position: "relative",
  height: 300,
  borderRadius: 10,
  background: "#020617",
  border: "1px dashed #1e293b",
  overflow: "hidden",
};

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

/** Panel A — Animation-layout-delay-children.tsx: parent + child both `layout`. */
function DelayChildrenPanel(): JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const parentMeasure = useRef<HTMLSpanElement | null>(null);
  const childMeasure = useRef<HTMLSpanElement | null>(null);

  const onParentMeasure = (snapshot: LayoutSnapshot): void => {
    if (parentMeasure.current !== null) parentMeasure.current.textContent = fmt(snapshot.rect);
  };
  const onChildMeasure = (snapshot: LayoutSnapshot): void => {
    if (childMeasure.current !== null) childMeasure.current.textContent = fmt(snapshot.rect);
  };

  return (
    <div style={PANEL} data-slot="lm-delay">
      <div style={PANEL_LABEL}>Animation-layout-delay-children · click the card</div>
      <div style={STAGE}>
        <motion.div
          data-slot="lm-delay-parent"
          layout
          initial={false}
          animate={{ borderRadius: isOpen ? 0 : 20 }}
          style={
            isOpen
              ? {
                  position: "absolute",
                  top: 12,
                  right: 12,
                  bottom: 12,
                  width: 190,
                  background: "#2a2a33",
                  padding: 16,
                  cursor: "pointer",
                }
              : {
                  position: "absolute",
                  bottom: 24,
                  left: "50%",
                  marginLeft: -110,
                  width: 220,
                  background: "#2a2a33",
                  padding: 16,
                  cursor: "pointer",
                }
          }
          onClick={() => setIsOpen((v) => !v)}
          transition={{
            default: { visualDuration: 0.5, bounce: 0 },
            borderRadius: { duration: 0.4, ease: "linear" },
          }}
          onLayoutMeasure={onParentMeasure}
        >
          <motion.div
            data-slot="lm-delay-child"
            layout
            style={
              isOpen
                ? {
                    borderRadius: "50%",
                    background: "#22cc88",
                    width: 110,
                    height: 110,
                    position: "relative",
                    left: 20,
                    top: 20,
                  }
                : {
                    borderRadius: "50%",
                    background: "#22cc88",
                    width: 60,
                    height: 60,
                  }
            }
            transition={{ delay: 0.5, visualDuration: 0.7, bounce: 0.3 }}
            onLayoutMeasure={onChildMeasure}
          />
        </motion.div>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        parent <span data-slot="lm-delay-parent-measure" ref={parentMeasure} />
        <br />
        child <span data-slot="lm-delay-child-measure" ref={childMeasure} />
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        Both boxes FLIP on the same commit; the parent's corners round off through the stage
        while the avatar grows. The child's <code>delay: 0.5</code> shaped framer-motion's
        projection timing — this bridge's inversion is a fixed 180ms, so it lands with the
        parent.
      </div>
    </div>
  );
}

/** Panel B — Animation-layout-seperate-children.tsx: one box, per-property timing. */
function SeparateChildrenPanel(): JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const boxMeasure = useRef<HTMLSpanElement | null>(null);
  const ballMeasure = useRef<HTMLSpanElement | null>(null);

  const onBoxMeasure = (snapshot: LayoutSnapshot): void => {
    if (boxMeasure.current !== null) boxMeasure.current.textContent = fmt(snapshot.rect);
  };
  const onBallMeasure = (snapshot: LayoutSnapshot): void => {
    if (ballMeasure.current !== null) ballMeasure.current.textContent = fmt(snapshot.rect);
  };

  return (
    <div style={PANEL} data-slot="lm-separate">
      <div style={PANEL_LABEL}>Animation-layout-seperate-children · click the box</div>
      <div style={STAGE}>
        <motion.div
          data-slot="lm-separate-box"
          layout
          onClick={() => setIsOpen((v) => !v)}
          style={{
            position: "absolute",
            backgroundColor: "#e2e8f0",
            cursor: "pointer",
            ...(isOpen
              ? { top: 8, right: 8, bottom: 8, width: 150 }
              : { bottom: 30, left: 24, width: 130, height: 44 }),
          }}
          transition={{
            x: { duration: 0.65, ease: [0.4, 0, 0.1, 1] as const },
            y: {
              delay: isOpen ? 0.1 : 0,
              duration: isOpen ? 0.55 : 0.25,
              ease: isOpen ? "easeInOut" : ([0.4, 0, 0.1, 1] as const),
            },
          }}
          onLayoutMeasure={onBoxMeasure}
        >
          <motion.div
            data-slot="lm-separate-ball"
            layout
            style={{
              position: "relative",
              top: 10,
              left: 10,
              width: 44,
              height: 44,
              backgroundColor: "#ef4444",
              borderRadius: 22,
            }}
            transition={{ duration: 0.5 }}
            onLayoutMeasure={onBallMeasure}
          />
        </motion.div>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        box <span data-slot="lm-separate-box-measure" ref={boxMeasure} />
        <br />
        ball <span data-slot="lm-separate-ball-measure" ref={ballMeasure} />
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        framer-motion gave x and y their own curves so the box would arrive as a slide plus a
        grow; here the per-property map is accepted but the FLIP settles both axes on one
        180ms curve — the readouts still show each commit's measured box.
      </div>
    </div>
  );
}

function Demo(): JSX.Element {
  return (
    <div data-example="compat-layout-measure">
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: 12,
        }}
      >
        <DelayChildrenPanel />
        <SeparateChildrenPanel />
      </div>

      <p className="muted">
        <code>layout</code> FLIPs the element's box between commits and{" "}
        <code>onLayoutMeasure</code> reports every measured rect as plain data{" "}
        <code>{"{rect:{x,y,width,height}}"}</code> — here written straight to the DOM, because a
        React update inside the measure pass would re-commit while the inversion is still on
        the element.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-layout-measure",
  group: "compat",
  title: "Layout flips with measured-rect readouts",
  blurb:
    "Two Animation-layout-* examples — a delayed-child card and a per-property-timed box — with onLayoutMeasure reporting each commit's box (Animation-layout-delay-children, Animation-layout-seperate-children).",
  tryThis: [
    "Click the grey card: it expands to fill the stage while the green avatar grows inside it — watch both measure readouts",
    "Click the white box in the right panel: it slides and resizes while the red ball follows",
    "The measure lines update on every commit the layout hook reads, flip or no flip",
  ],
  uses: [
    "layout (both axes)",
    "nested layout elements",
    "onLayoutMeasure → LayoutSnapshot",
    "per-property transition map (carried, not retiming the FLIP)",
    "bezier-tuple ease",
  ],
  Component: Demo,
};
