import { useRef, useState, type JSX } from "react";
import { motion, useAnimate, useAnimation } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// Imperative animation two ways: useAnimation hands variant steps to a
// motion.div through the controls object (start/stop/set, promise on settle),
// and useAnimate animates a plain element's keyframes with a playback handle
// (stop/finish) — the two imperative surfaces a framer host reaches for.

const BOX_VARIANTS = {
  idle: { scale: 1, rotate: 0, backgroundColor: "#1e293b" },
  pulse: { scale: 1.15, rotate: 8, backgroundColor: "#312e81", transition: { type: "spring" as const, stiffness: 300, damping: 18 } },
  spin: { scale: 1, rotate: 180, backgroundColor: "#0c4a6e", transition: { duration: 0.7, ease: "easeInOut" as const } },
};

function Demo(): JSX.Element {
  const controls = useAnimation();
  const [scope, imperativeAnimate] = useAnimate();
  const targetRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState("idle");

  const play = async (): Promise<void> => {
    setStatus("playing");
    // Steps run in order, each waiting for the subscribers' settle — the same
    // sequencing variants give declaratively, driven imperatively.
    await controls.start(["pulse", "spin"]);
    setStatus("done");
  };

  const pop = (): void => {
    setStatus("useAnimate");
    // Scoped imperative: keyframes on a plain div inside the scope ref, with
    // the playback handle kept for stop/finish.
    void imperativeAnimate(
      targetRef.current,
      { scale: [1, 1.4, 1], opacity: [1, 0.4, 1] },
      { duration: 0.6, ease: [0.42, 0, 0.58, 1] },
    );
  };

  return (
    <div data-example="compat-imperative" ref={scope}>
      <div className="row" data-slot="ia-controls">
        <button type="button" data-slot="ia-play" onClick={() => void play()}>Play sequence</button>
        <button type="button" data-slot="ia-stop" onClick={() => controls.stop()}>Stop controls</button>
        <button type="button" data-slot="ia-set" onClick={() => controls.set("idle")}>Snap to idle</button>
        <button type="button" data-slot="ia-pop" onClick={pop}>useAnimate pop</button>
        <span className="muted" data-slot="ia-status">{status}</span>
      </div>

      <div style={{ display: "flex", gap: 24, marginTop: 20, alignItems: "center" }}>
        <motion.div
          data-slot="ia-box"
          animate={controls}
          variants={BOX_VARIANTS}
          initial="idle"
          onClick={() => void play()}
          style={{
            width: 96,
            height: 96,
            borderRadius: 16,
            border: "1px solid #334155",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            fontWeight: 700,
          }}
        >
          controls
        </motion.div>

        <div
          ref={targetRef}
          data-slot="ia-target"
          style={{
            width: 64,
            height: 64,
            borderRadius: "50%",
            background: "#f59e0b",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          useAnimate
        </div>
      </div>

      <p className="muted">
        <code>useAnimation</code> steps run pulse → spin with settle-between-steps semantics;
        <code> stop()</code> releases waiters, <code>set()</code> jumps without animating.
        <code> useAnimate</code> animates the amber circle's keyframes through its ref with a
        playback handle.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-imperative",
  group: "compat",
  title: "Imperative animation: controls and useAnimate",
  blurb:
    "useAnimation drives variant steps on a motion.div (start/stop/set, settle-aware sequencing); useAnimate runs keyframes on a plain element with a playback handle.",
  tryThis: [
    "Play sequence: pulse springs, then spin tweens — each waits for settle",
    "Stop mid-flight releases the pending step",
    "Snap to idle jumps without animating",
    "useAnimate pop: keyframe array on the amber circle",
  ],
  uses: ["useAnimation", "useAnimate", "variants", "keyframes", "playback handle"],
  Component: Demo,
};
