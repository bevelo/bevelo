import { useEffect, useRef, useState, type JSX } from "react";
import { animate, createScheduler, easeInOut, mixValue, morphPath, parseValue } from "@ui-kit/motion";
import type { Animation, Driver, ParsedValue, PathMorph } from "@ui-kit/motion";
import type { Experiment } from "../types";

// The flubber demo, rebuilt from the engine's own pieces. Flubber contributed two ideas —
// resample two outlines to a common point count, then find the rotation that lines them up —
// and both belong to the host, not to morphPath(): the engine interpolates path data, it does
// not decide which point of A becomes which point of B.
//
// So this is the calling pattern morphPath() documents. The six icons have six different
// command structures, which morphPath() rejects by design; each outline is measured with
// getPointAtLength, sampled at equal arc length, and re-emitted as one skeleton —
// M + 119×L + Z — that every shape shares. Then the sample ring of the incoming shape is
// rotated by the offset that costs the least travel, so shapes slide into each other instead
// of twisting, and morphPath() does the rest.
//
// The browser answers the geometry. An engine that cannot (jsdom, a server render) shows the
// icons as drawn: a guessed sample ring would morph into a lie, which is the same reason
// createSvgStage wants a documented length rather than a plausible one.

/** Icons from https://github.com/veltman/flubber/blob/master/demos/basic-svg.html, in a 24-unit box. */
interface Shape {
  readonly id: string;
  readonly label: string;
  readonly d: string;
  readonly color: string;
}

const SHAPES = [
  {
    id: "lightning",
    label: "lightning",
    d: "M7 2v11h3v9l7-12h-4l4-8z",
    color: "#fff312",
  },
  {
    id: "hand",
    label: "hand",
    d: "M23 5.5V20c0 2.2-1.8 4-4 4h-7.3c-1.08 0-2.1-.43-2.85-1.19L1 14.83s1.26-1.23 1.3-1.25c.22-.19.49-.29.79-.29.22 0 .42.06.6.16.04.01 4.31 2.46 4.31 2.46V4c0-.83.67-1.5 1.5-1.5S11 3.17 11 4v7h1V1.5c0-.83.67-1.5 1.5-1.5S15 .67 15 1.5V11h1V2.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5V11h1V5.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5z",
    color: "#ff0088",
  },
  {
    id: "plane",
    label: "plane",
    d: "M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z",
    color: "#dd00ee",
  },
  {
    id: "heart",
    label: "heart",
    d: "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z",
    color: "#9911ff",
  },
  {
    id: "note",
    label: "note",
    d: "M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z",
    color: "#0d63f8",
  },
  {
    id: "star",
    label: "star",
    d: "M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z",
    color: "#0cdcf7",
  },
] as const satisfies readonly [Shape, ...Shape[]];

/**
 * Points per outline, and why the resample is cubic rather than a polyline.
 *
 * A point-for-point morph needs the same number of slots in every outline, so the resample
 * decides what the in-between shape looks like. Straight chords (M + N×L + Z) are the obvious
 * choice and the wrong one: at any usable count they read as a faceted polygon, and the icons
 * stop looking like the icons — a star at 120 samples loses its points and a heart loses its
 * curve. Cubic segments cost three times the numbers and fix both: each segment carries the
 * outline's own tangents, so a smooth run stays smooth, while a detected corner gets one-sided
 * tangents and stays sharp.
 *
 * The skeleton is the same for every shape — M + N×C + Z — which is what morphPath() requires.
 * Where the corners fall differs per icon, and that is the point: the numbers interpolate, so
 * a corner in one shape grows out of a curve in another instead of snapping.
 */
const SAMPLES = 128;

/** A turn sharper than this between consecutive chords is a corner, not curvature. */
const CORNER_DEGREES = 32;

const MORPH_MS = 800;
const HOLD_MS = 500;

type Point = readonly [number, number];

/**
 * Ring access with the modulo in one place.
 *
 * The rings are built from SAMPLES > 0 points and the cycle walks them by index, so the
 * lookups are always in range. The second modulo is the one that matters: JavaScript's `%`
 * keeps the sign, so asking for index -1 (the point before the start, which is how the first
 * segment reads its neighbour) would otherwise miss and be answered with the start again.
 */
function ringAt(ring: readonly Point[], index: number): Point {
  const count = ring.length;
  return ring[((index % count) + count) % count] ?? (ring[0] as Point);
}

function shapeOf(index: number): Shape {
  return SHAPES[index % SHAPES.length] as Shape;
}

function ringOf(rings: readonly (readonly Point[])[], index: number): readonly Point[] {
  return rings[index % rings.length] as readonly Point[];
}

/** One leg of the cycle: the outline it leaves, the one it becomes, and the sampler between. */
interface CyclePair {
  readonly from: Shape;
  readonly to: Shape;
  readonly morph: PathMorph;
  readonly fromFill: ParsedValue;
  readonly toFill: ParsedValue;
}

function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Compact number for path data: 3 decimals, trailing zeros stripped. */
function num(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/**
 * Equal-arc-length samples of an outline, in the path's own coordinates.
 *
 * No centring or normalising: the icons are drawn in one 24-unit box, and rescaling each to
 * fill the box would make a heart and a lightning bolt claim the same area — the opposite of
 * what an icon set means. A path the engine cannot measure returns undefined rather than a
 * ring invented from the control points.
 */
function sampleOutline(probe: SVGPathElement, d: string): readonly Point[] | undefined {
  probe.setAttribute("d", d);
  if (typeof probe.getTotalLength !== "function" || typeof probe.getPointAtLength !== "function") {
    return undefined;
  }
  const total = probe.getTotalLength();
  if (!Number.isFinite(total) || total <= 0) return undefined;
  const ring: Point[] = [];
  for (let index = 0; index < SAMPLES; index += 1) {
    const point = probe.getPointAtLength((index / SAMPLES) * total);
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return undefined;
    ring.push([point.x, point.y]);
  }
  return ring;
}

/**
 * The offset into `to` that makes it travel the least distance onto `from` — flubber's
 * alignment, reduced to the one thing it does: a point-to-point morph twists when the two
 * rings start at unrelated places on the outline, and one shared offset fixes it.
 *
 * The search is the full ring because the rings are short (SAMPLES, built once) and a morph is
 * built once. The early exit is safe: a running cost only grows, so it cannot beat the best yet.
 */
function alignOffset(from: readonly Point[], to: readonly Point[]): number {
  let bestOffset = 0;
  let bestCost = Number.POSITIVE_INFINITY;
  for (let offset = 0; offset < to.length; offset += 1) {
    let cost = 0;
    for (let index = 0; index < from.length; index += 1) {
      const start = ringAt(from, index);
      const end = ringAt(to, index + offset);
      cost += (start[0] - end[0]) ** 2 + (start[1] - end[1]) ** 2;
      if (cost >= bestCost) break;
    }
    if (cost < bestCost) {
      bestCost = cost;
      bestOffset = offset;
    }
  }
  return bestOffset;
}

/**
 * The ring rotated so `offset` becomes index 0 — alignment expressed as a different start
 * point rather than as an index that every later step has to remember to add.
 */
function rotateRing(ring: readonly Point[], offset: number): readonly Point[] {
  const out: Point[] = [];
  for (let step = 0; step < ring.length; step += 1) out.push(ringAt(ring, offset + step));
  return out;
}

/** Turn angle at `cur`, in degrees: 0 is straight on, 180 is a full reversal. */
function turnDegrees(prev: Point, cur: Point, next: Point): number {
  const inX = cur[0] - prev[0];
  const inY = cur[1] - prev[1];
  const outX = next[0] - cur[0];
  const outY = next[1] - cur[1];
  const inLen = Math.hypot(inX, inY);
  const outLen = Math.hypot(outX, outY);
  if (inLen === 0 || outLen === 0) return 0;
  const cosine = (inX * outX + inY * outY) / (inLen * outLen);
  return (Math.acos(Math.min(1, Math.max(-1, cosine))) * 180) / Math.PI;
}

/**
 * A closed cubic spline through the ring: M + N×C + Z — the shared skeleton.
 *
 * Catmull-Rom through the samples, which is the cheapest way to make a polygon stop looking
 * like one: each control point leans on its neighbours, so a run of samples becomes one smooth
 * curve instead of N chords. At a detected corner the tangent is taken one-sided — the segments
 * on either side of it leave and arrive along their own chord — because averaging across a
 * corner is exactly what rounds it off.
 *
 * Every icon is emitted this way, so the segment count is always SAMPLES and the command
 * structure is always one M, SAMPLES C's and one Z, whatever the icon's own path was.
 */
function splinePath(ring: readonly Point[]): string {
  const count = ring.length;
  const cornerAt = (index: number): boolean =>
    turnDegrees(ringAt(ring, index - 1), ringAt(ring, index), ringAt(ring, index + 1)) > CORNER_DEGREES;

  const start = ringAt(ring, 0);
  let out = "M " + num(start[0]) + " " + num(start[1]);
  for (let index = 0; index < count; index += 1) {
    const cur = ringAt(ring, index);
    const next = ringAt(ring, index + 1);
    const prev = ringAt(ring, index - 1);
    const after = ringAt(ring, index + 2);

    // Leaving `cur`: a corner follows its own chord; a smooth point follows the central
    // difference, which is the Catmull-Rom tangent (the /6 is what makes N cubics through
    // equal-arc-length samples reproduce a circle to within a pixel).
    const c1x = cornerAt(index) ? cur[0] + (next[0] - cur[0]) / 3 : cur[0] + (next[0] - prev[0]) / 6;
    const c1y = cornerAt(index) ? cur[1] + (next[1] - cur[1]) / 3 : cur[1] + (next[1] - prev[1]) / 6;
    // Arriving at `next`: the same rule read from the other end.
    const c2x = cornerAt(index + 1) ? next[0] - (next[0] - cur[0]) / 3 : next[0] - (after[0] - cur[0]) / 6;
    const c2y = cornerAt(index + 1) ? next[1] - (next[1] - cur[1]) / 3 : next[1] - (after[1] - cur[1]) / 6;

    out +=
      " C " + num(c1x) + " " + num(c1y) + " " + num(c2x) + " " + num(c2y) + " " + num(next[0]) + " " + num(next[1]);
  }
  return out + " Z";
}

/**
 * Every leg of the cycle, morph included, or undefined when the engine cannot measure.
 *
 * The last leg returns to the first shape, so the wrap is a morph like any other: the array
 * has no duplicate entry to hide a jump, and the fill — driven by the same leg — wraps with it.
 */
function buildCycle(probe: SVGPathElement): readonly CyclePair[] | undefined {
  const rings: Array<readonly Point[]> = [];
  for (const shape of SHAPES) {
    const ring = sampleOutline(probe, shape.d);
    if (ring === undefined) return undefined;
    rings.push(ring);
  }

  const pairs: CyclePair[] = [];
  for (let index = 0; index < SHAPES.length; index += 1) {
    const from = shapeOf(index);
    const to = shapeOf(index + 1);
    const fromRing = ringOf(rings, index);
    const toRing = rotateRing(ringOf(rings, index + 1), alignOffset(fromRing, ringOf(rings, index + 1)));
    pairs.push({
      from,
      to,
      morph: morphPath(splinePath(fromRing), splinePath(toRing)),
      fromFill: parseValue(from.color),
      toFill: parseValue(to.color),
    });
  }
  return pairs;
}

function Demo(): JSX.Element {
  const [pairIndex, setPairIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<"starting" | "morphing" | "holding" | "paused" | "static">("starting");
  const [overrideNote, setOverrideNote] = useState<string | null>(null);

  const pathRef = useRef<SVGPathElement | null>(null);
  const probeRef = useRef<SVGPathElement | null>(null);
  const toggleRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const path = pathRef.current;
    const probe = probeRef.current;
    const pairs = probe === null ? undefined : buildCycle(probe);
    if (pairs === undefined || path === null) {
      // Nothing can be morphed without a measured outline. The first icon is still drawn, so
      // the example reads as "this needs a browser" instead of "this is broken".
      if (path !== null) {
        path.setAttribute("d", SHAPES[0].d);
        path.setAttribute("fill", SHAPES[0].color);
      }
      setPhase("static");
      setOverrideNote("This engine has no path geometry, so the icons are shown as drawn — open the gallery in a browser to see the cycle.");
      return;
    }

    const driver: Driver = { scheduler: createScheduler(), reducedMotion: prefersReducedMotion };
    let disposed = false;
    let animation: Animation | null = null;
    let holdHandle: number | null = null;
    let paused = false;
    let pairAt = 0;

    /** The effect is the only writer of `d` and `fill` — React never binds them, so no render can clobber a frame. */
    const write = (value: number, pair: CyclePair): void => {
      path.setAttribute("d", pair.morph.at(value));
      path.setAttribute("fill", String(mixValue(pair.fromFill, pair.toFill, value)));
      if (!disposed) setProgress(Math.round(value * 100));
    };

    /**
     * The beat between morphs, counted on the same clock as the motion. A setTimeout would
     * drift against the scheduler and keep firing while the pause is on.
     */
    const hold = (ms: number): void => {
      const endsAt = driver.scheduler.now() + ms;
      const step = (): void => {
        holdHandle = null;
        if (disposed || paused) return;
        if (driver.scheduler.now() >= endsAt) {
          play((pairAt + 1) % pairs.length);
          return;
        }
        holdHandle = driver.scheduler.request(step);
      };
      holdHandle = driver.scheduler.request(step);
    };

    const play = (index: number): void => {
      const pair = pairs[index];
      if (pair === undefined) return;
      animation?.stop();
      pairAt = index;
      setPairIndex(index);
      setPhase("morphing");
      animation = animate({
        from: 0,
        to: 1,
        driver,
        easing: easeInOut,
        durationMs: MORPH_MS,
        onUpdate: (value) => write(value, pair),
        onComplete: () => {
          if (disposed) return;
          setPhase("holding");
          hold(HOLD_MS);
        },
      });
    };

    toggleRef.current = (): void => {
      if (!paused) {
        paused = true;
        animation?.pause();
        if (holdHandle !== null) {
          driver.scheduler.cancel(holdHandle);
          holdHandle = null;
        }
        setPhase("paused");
        return;
      }
      paused = false;
      // A paused morph resumes where it froze; a paused hold restarts its beat, because the
      // hold is a rest between shapes rather than a value anyone is watching.
      if (animation !== null && !animation.done) {
        animation.play();
        setPhase("morphing");
        return;
      }
      setPhase("holding");
      hold(HOLD_MS);
    };

    if (driver.reducedMotion()) {
      const first = pairs[0];
      if (first !== undefined) write(0, first);
      setPhase("static");
      setOverrideNote("Reduced motion is on, so the cycle holds its first shape. Turn it off to let the outlines travel.");
      return () => {
        disposed = true;
        toggleRef.current = null;
      };
    }

    const first = pairs[0];
    if (first !== undefined) write(0, first);
    setPhase("holding");
    hold(HOLD_MS);

    return () => {
      disposed = true;
      toggleRef.current = null;
      animation?.stop();
      animation = null;
      if (holdHandle !== null) {
        driver.scheduler.cancel(holdHandle);
        holdHandle = null;
      }
    };
  }, []);

  const from = SHAPES[pairIndex] ?? SHAPES[0];
  const to = SHAPES[(pairIndex + 1) % SHAPES.length] ?? SHAPES[0];
  // A static example has nothing to pause: the engine could not measure, or the user asked
  // for reduced motion and the cycle never started.
  const isStatic = phase === "static";

  return (
    <div data-example="motion-shape-cycle">
      <div data-slot="m-lab">
        {/* The original demo's frame: a 400-unit box with the icon drawn in a 24-unit grid and
            scaled up. 16 rather than 17 because the icons are 24 units tall — at 17 the hand
            (y 0..24) would run 8 units past the bottom edge and clip. 8 + 24×16 = 392, which
            leaves the same few units of breathing room on every side. */}
        <svg
          data-slot="v-svg"
          width={400}
          height={400}
          viewBox="0 0 400 400"
          role="img"
          aria-label={"Outline morphing from " + from.label + " to " + to.label}
        >
          <g transform="translate(8 8) scale(16 16)">
            <path ref={pathRef} data-slot="v-shape" />
          </g>
          {/* Measured, never painted: the ring is read from this path in the element's own units. */}
          <path ref={probeRef} data-slot="v-probe" fill="none" stroke="none" aria-hidden="true" />
        </svg>
        <div data-slot="m-panel">
          <button type="button" data-slot="m-action" onClick={() => toggleRef.current?.()} disabled={isStatic}>
            {phase === "paused" ? "Resume" : "Pause"}
          </button>
          <dl data-slot="m-readout">
            <div data-slot="m-stat">
              <dt>shape</dt>
              <dd>
                {from.label} → {to.label}
              </dd>
            </div>
            <div data-slot="m-stat">
              <dt>progress</dt>
              <dd>{progress} %</dd>
            </div>
          </dl>
        </div>
      </div>
      {overrideNote === null ? (
        <p data-slot="m-note">
          morphPath() refuses these six icons as written — six different command structures. Each outline is
          sampled at equal arc length and re-emitted as one cubic spline, M + {(SAMPLES)}×C + Z, with corners
          detected and kept sharp; the ring is then rotated by the offset that costs the least travel, and the
          fill rides the same progress so shape and colour cannot drift apart.
        </p>
      ) : (
        <p data-slot="m-note">{overrideNote}</p>
      )}
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-shape-cycle",
  group: "motion",
  title: "An icon that melts into the next",
  blurb:
    "Flubber's six-shape cycle on the engine's own morphPath(): outlines are resampled to one command skeleton and rotation-aligned, then travel on the same 800 ms clock as their fill.",
  tryThis: [
    "Pause mid-morph and look at the in-between shape",
    "Watch the fill: it lerps on the same progress the outline does",
    "Let it wrap from star back to lightning — the last leg closes the loop with no jump",
  ],
  uses: ["morphPath", "animate", "mixValue", "createScheduler"],
  Component: Demo,
};
