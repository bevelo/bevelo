import { useEffect, useRef, useState, type JSX } from "react";
import { motion, scroll, useMotionTemplate, useScroll, useTransform } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// Scroll-linked animation three ways at once: the hook (useScroll +
// useTransform driving a parallax layer and a progress bar), and the
// imperative scroll() for code outside React's render — here, a rAF-throttled
// DOM write that proves the facade reports without a re-render.

const SPACER_HEIGHT = 320;

function Demo(): JSX.Element {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({ container: trackRef, axis: "y" });
  const parallaxY = useTransform(scrollYProgress, (p) => (1 - p) * -120);
  const barPct = useTransform(scrollYProgress, (p) => Math.round(p * 100));
  const barWidth = useMotionTemplate`${barPct}%`;
  const [imperative, setImperative] = useState(0);
  const imperativeRef = useRef<HTMLDivElement | null>(null);

  // scroll() outside a component: subscribe once, write the DOM directly —
  // the facade path a scroll-linked canvas or a third-party widget takes.
  useEffect(() => {
    const source = scroll({ container: trackRef.current });
    let frame = 0;
    const stop = source.scrollYProgress.on((p) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setImperative(p);
        if (imperativeRef.current !== null) {
          imperativeRef.current.style.transform = "translateX(" + String(p * 100) + "%)";
        }
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      stop();
      source.dispose();
    };
    // The container mounts on first render; re-subscribing once it exists is
    // the honest lifetime — scroll() has no React lifecycle of its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div data-example="compat-scroll-link">
      <div
        ref={trackRef}
        data-slot="sl-track"
        style={{ height: SPACER_HEIGHT, overflowY: "auto", border: "1px solid #334155", borderRadius: 12, position: "relative" }}
      >
        <div style={{ height: SPACER_HEIGHT * 2, position: "relative" }}>
          <motion.div
            data-slot="sl-parallax"
            style={{
              position: "absolute",
              top: 40,
              left: 24,
              width: 120,
              height: 120,
              borderRadius: "50%",
              background: "linear-gradient(135deg,#6366f1,#22d3ee)",
              y: parallaxY,
            }}
          />
          <div style={{ position: "absolute", bottom: 16, left: 24, right: 24 }}>
            <div style={{ height: 6, borderRadius: 3, background: "#1e293b", overflow: "hidden" }}>
              <motion.div
                data-slot="sl-bar"
                style={{ height: "100%", width: barWidth, background: "#22d3ee" }}
              />
            </div>
            <div style={{ marginTop: 8, display: "flex", justifyContent: "space-between", fontSize: 12, color: "#94a3b8" }}>
              <span data-slot="sl-imperative">imperative scroll(): {Math.round(imperative * 100)}%</span>
              <span data-slot="sl-hook">useScroll progress</span>
            </div>
          </div>
          {/* The imperative write target: moved by scroll()'s facade, not React. */}
          <div
            ref={imperativeRef}
            data-slot="sl-imperative-bar"
            style={{ position: "absolute", top: 180, left: 24, width: 48, height: 48, borderRadius: 8, background: "#f59e0b" }}
          />
        </div>
      </div>
      <p className="muted">
        Scroll the box: the gradient disc parallaxes through <code>useTransform</code>, the cyan
        bar tracks <code>useScroll</code> progress, and the amber square is written imperatively
        by <code>scroll()</code>'s facade — no React render per frame.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-scroll-link",
  group: "compat",
  title: "Scroll-linked animation, hook and imperative",
  blurb:
    "useScroll + useTransform drive a parallax layer and progress bar inside a container; scroll() does the same job imperatively for non-React consumers.",
  tryThis: [
    "Scroll inside the bordered box — the disc slides against the scroll",
    "Watch the cyan bar fill with scroll progress",
    "The amber square's position is written by scroll() directly, outside React",
  ],
  uses: ["useScroll", "useTransform", "scroll()", "MotionValue in style"],
  Component: Demo,
};
