import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import { animate, createScheduler, linear, morphPath } from "@bevelo/motion";
import type { Animation, Driver } from "@bevelo/motion";
import type { Experiment } from "../types";

// Motion's svg path demos go one further than path-dash: the `d` itself
// interpolates. morphPath() is the pure half — it parses both paths, requires
// one command structure, and emits a `d` at any progress; animate() supplies
// the clock. The blob shapes are generated here so both paths provably share
// their M + 8×C + Z skeleton — the exact-match contract morphPath enforces.

const CX = 110;
const CY = 110;
const R = 78;

/** Closed Catmull-Rom blob: M + one cubic per point + Z, same skeleton for any point set. */
function blobPath(radii: readonly number[], phase = 0): string {
  const n = radii.length;
  const pt = (i: number): [number, number] => {
    const angle = phase + (i / n) * Math.PI * 2;
    const r = radii[i % n] ?? R;
    return [CX + Math.cos(angle) * r, CY + Math.sin(angle) * r];
  };
  const num = (v: number): string => v.toFixed(1);
  const parts: string[] = [`M ${num(pt(0)[0])} ${num(pt(0)[1])}`];
  for (let i = 0; i < n; i += 1) {
    const pPrev = pt(i - 1);
    const pCur = pt(i);
    const pNext = pt(i + 1);
    const pAfter = pt(i + 2);
    // Catmull-Rom → cubic: the curve leaves pCur toward pNext, so the first
    // control point leans on the previous point and the second on the next.
    const c1x = pCur[0] + (pNext[0] - pPrev[0]) / 6;
    const c1y = pCur[1] + (pNext[1] - pPrev[1]) / 6;
    const c2x = pNext[0] - (pAfter[0] - pCur[0]) / 6;
    const c2y = pNext[1] - (pAfter[1] - pCur[1]) / 6;
    parts.push(`C ${num(c1x)} ${num(c1y)} ${num(c2x)} ${num(c2y)} ${num(pNext[0])} ${num(pNext[1])}`);
  }
  return parts.join(" ") + " Z";
}

const BLOB_A = blobPath([R, R * 0.82, R, R * 0.86, R, R * 0.8, R, R * 0.9]);
const BLOB_B = blobPath([R * 0.55, R * 1.05, R * 0.5, R * 0.95, R * 1.08, R * 0.6, R, R * 0.98], Math.PI / 8);

function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Demo(): JSX.Element {
  const [phase, setPhase] = useState<"idle" | "morphing" | "landed">("idle");
  const [direction, setDirection] = useState<1 | -1>(1);
  const [progress, setProgress] = useState(0);
  const pathRef = useRef<SVGPathElement | null>(null);
  const animRef = useRef<Animation | null>(null);
  const driverRef = useRef<Driver | null>(null);
  const aliveRef = useRef(true);
  const progressRef = useRef(0);

  const morph = useMemo(() => morphPath(BLOB_A, BLOB_B), []);

  useEffect(() => {
    aliveRef.current = true;
    driverRef.current = { scheduler: createScheduler(), reducedMotion: prefersReducedMotion };
    const path = pathRef.current;
    if (path !== null) path.setAttribute("d", BLOB_A);
    return () => {
      aliveRef.current = false;
      animRef.current?.stop();
      animRef.current = null;
      driverRef.current = null;
    };
  }, []);

  const writeD = (t: number): void => {
    progressRef.current = t;
    pathRef.current?.setAttribute("d", morph.at(t));
    if (aliveRef.current) setProgress(Math.round(t * 100));
  };

  const morphTo = (target: number): void => {
    const driver = driverRef.current;
    if (driver === null) return;
    animRef.current?.stop();
    const from = progressRef.current;
    const animation = animate({
      from,
      to: target,
      easing: linear,
      durationMs: 900,
      driver,
      onUpdate: (value) => writeD(value),
      onComplete: () => {
        if (!aliveRef.current) return;
        setPhase("landed");
      },
    });
    animRef.current = animation;
    setPhase("morphing");
    setDirection(target > from ? 1 : -1);
  };

  const toggle = (): void => {
    morphTo(progressRef.current > 0.5 ? 0 : 1);
  };

  const reverse = (): void => {
    const animation = animRef.current;
    if (animation !== null && !animation.done) {
      animation.reverse();
      setDirection(direction === 1 ? -1 : 1);
      return;
    }
    morphTo(progressRef.current > 0.5 ? 0 : 1);
  };

  return (
    <div data-example="motion-path-morph">
      <div data-slot="m-lab">
        <svg data-slot="v-svg" viewBox="0 0 220 220" role="img" aria-label="Morphing blob">
          <defs>
            <linearGradient id="blob-fill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#7c6cf0" />
              <stop offset="1" stopColor="#3fa7d6" />
            </linearGradient>
          </defs>
          <path ref={pathRef} data-slot="v-blob" fill="url(#blob-fill)" stroke="#a8b6e0" strokeWidth="1.5" />
        </svg>
        <div data-slot="m-panel">
          <div data-slot="m-actions">
            <button type="button" data-slot="m-action" onClick={toggle}>
              {progressRef.current > 0.5 ? "Morph back" : "Morph"}
            </button>
            <button type="button" data-slot="m-action" onClick={reverse}>
              Reverse
            </button>
          </div>
          <label data-slot="m-control">
            <span data-slot="m-control-label">
              progress <output>{progress} %</output>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={progress}
              onChange={(event) => {
                animRef.current?.pause();
                writeD(Number(event.currentTarget.value) / 100);
                setPhase("landed");
              }}
            />
          </label>
        </div>
      </div>
      <dl data-slot="m-readout">
        <div data-slot="m-stat">
          <dt>state</dt>
          <dd>{phase}</dd>
        </div>
        <div data-slot="m-stat">
          <dt>commands</dt>
          <dd>{morph.commands} per path</dd>
        </div>
        <div data-slot="m-stat">
          <dt>direction</dt>
          <dd>{direction > 0 ? "A → B" : "B → A"}</dd>
        </div>
      </dl>
      <p data-slot="m-note">
        morphPath() requires one command structure — same letters, same count — and rejects arcs outright.
        The scrubber pauses the motion and writes d directly, like Motion's attr d interpolation.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-path-morph",
  group: "motion",
  title: "Path data that morphs",
  blurb: "morphPath() interpolates the d attribute itself — two same-structure paths become one sampler, and animate() drives it. Scrub or reverse mid-flight.",
  tryThis: [
    "Morph the blob, then Reverse mid-flight",
    "Drag the progress slider — it pauses and writes d directly",
    "Morph back and forth; the cubic skeleton never changes, only the numbers",
  ],
  uses: ["morphPath", "animate", "createScheduler"],
  Component: Demo,
};
