import { useState, type JSX } from "react";
import { motion, useDragControls, useMotionValue } from "@bevelo/react-compat/motion";
import type { PanGestureInfo } from "@bevelo/motion";
import type { Experiment } from "../types";

// Gesture callbacks and the drag surface a framer-motion host reaches for:
// onTap/onPan families, globalTapTarget, direction lock, snap-to-cursor and
// the _dragX/_dragY readouts.

function Demo(): JSX.Element {
  const [log, setLog] = useState<string[]>([]);
  const [locked, setLocked] = useState(true);
  const [globalTap, setGlobalTap] = useState(false);
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const dragControls = useDragControls();

  const push = (line: string): void => setLog((current) => [line, ...current].slice(0, 6));

  return (
    <div data-example="compat-gestures-drag">
      <div className="row" data-slot="gd-controls">
        <label>
          <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} /> direction lock
        </label>
        <label>
          <input type="checkbox" checked={globalTap} onChange={(e) => setGlobalTap(e.target.checked)} /> global tap
        </label>
        <button
          type="button"
          onClick={(event) => dragControls.start({ clientX: event.clientX, clientY: event.clientY }, { snapToCursor: true })}
        >
          Snap a drag to this click
        </button>
      </div>

      <motion.div
        data-slot="gd-pad"
        style={{
          position: "relative",
          height: 240,
          borderRadius: 12,
          border: "1px solid #334155",
          overflow: "hidden",
        }}
      >
        <motion.div
          data-slot="gd-tap"
          onTapStart={() => push("tap start")}
          onTap={() => push("tap")}
          onTapCancel={() => push("tap cancel")}
          globalTapTarget={globalTap}
          style={{
            position: "absolute",
            left: 16,
            top: 16,
            width: 88,
            height: 48,
            borderRadius: 10,
            background: "#334155",
            display: "grid",
            placeItems: "center",
            fontSize: 12,
            cursor: "pointer",
          }}
        >
          tap me
        </motion.div>

        <motion.div
          data-slot="gd-pan"
          onPanStart={(_e: Event, info: PanGestureInfo) => push(`pan start Δ${Math.round(info.delta.x)},${Math.round(info.delta.y)}`)}
          onPan={(_e: Event, info: PanGestureInfo) => push(`pan ${Math.round(info.delta.x)},${Math.round(info.delta.y)} v${Math.round(Math.hypot(info.velocity.x, info.velocity.y))}`)}
          onPanEnd={() => push("pan end")}
          style={{
            position: "absolute",
            left: 120,
            top: 16,
            width: 88,
            height: 48,
            borderRadius: 10,
            background: "#1d4ed8",
            display: "grid",
            placeItems: "center",
            fontSize: 12,
            cursor: "grab",
          }}
        >
          pan me
        </motion.div>

        <motion.div
          data-slot="gd-drag"
          drag
          dragControls={dragControls}
          dragDirectionLock={locked}
          dragConstraints={{ left: -140, right: 140, top: -90, bottom: 90 }}
          dragElastic={0.2}
          dragMomentum={false}
          _dragX={dragX}
          _dragY={dragY}
          onDragStart={() => push("drag start")}
          onDrag={((_e: never, info: PanGestureInfo) => push(`drag ${Math.round(info.delta.x)},${Math.round(info.delta.y)}`)) as never}
          onDragEnd={() => push("drag end")}
          style={{
            position: "absolute",
            left: "50%",
            top: "55%",
            width: 96,
            height: 56,
            marginLeft: -48,
            marginTop: -28,
            borderRadius: 12,
            background: "#7c3aed",
            display: "grid",
            placeItems: "center",
            fontSize: 12,
            cursor: "grab",
          }}
        >
          drag me
        </motion.div>
      </motion.div>

      <ul data-slot="gd-log" className="muted" style={{ fontSize: 12, lineHeight: 1.6, paddingLeft: 18 }}>
        {log.map((line, index) => <li key={index}>{line}</li>)}
        {log.length === 0 && <li>Events land here — tap, pan, drag.</li>}
      </ul>
      <p className="muted">
        The drag box reports <code>_dragX/_dragY</code> readouts and honours{" "}
        <code>dragDirectionLock</code>; the pan box reports offset, delta and velocity per move.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-gestures-drag",
  group: "compat",
  title: "Gesture events and deep drag",
  blurb:
    "Tap/pan callbacks with geometry, direction lock, bounded elastic drag and imperative snap-to-cursor — the gesture surface a motion host actually uses.",
  tryThis: [
    "Tap the grey box, then drag off it before releasing: onTapCancel fires",
    "Pan the blue box: watch offset vs delta and the velocity readout",
    "Drag the purple box diagonally with direction lock on, then off",
    "Enable global tap and release outside the grey box: it still counts",
  ],
  uses: [
    "onTap/onTapStart/onTapCancel",
    "onPanStart/onPan/onPanEnd",
    "globalTapTarget",
    "dragDirectionLock",
    "dragConstraints object bounds",
    "dragElastic",
    "_dragX/_dragY",
    "dragControls.start snapToCursor",
  ],
  Component: Demo,
};
