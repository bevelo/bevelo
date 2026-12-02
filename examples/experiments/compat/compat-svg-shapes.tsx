import { useEffect, type JSX } from "react";
import { animate, motion, useMotionValue, useTransform } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// Motion's "Path drawing" example: twelve primitives, three repeating motifs, one draw-on
// animation each, staggered by the number each element carries.
//
// The container is the bare one the reference renders — a div and the svg, nothing else.
// The gallery supplies the frame around it (and its own Replay), so an example that grows a
// toolbar here would be showing chrome twice.
//
// Why this uses useMotionValue instead of the upstream variants bag: on this bridge
// `pathLength` is a *drawing channel* the SVG stage owns, and the only door into it is
// `style={{ pathLength }}` — the same door the motion repo's own SVG-path example uses
// (`style={{ pathLength, opacity }}` with useMotionValue/useTransform). A plain
// `pathLength={1}` prop is forwarded to the DOM as the SVG normalisation hint and never
// becomes a track; a variants bag resolves to scalar intents on that same prop path, so it
// cannot reach the drawing channel either.
//
// The fade is not a second track: upstream derives opacity from the draw with
// useTransform(pathLength, [0.1, 0.3], [0, 1]), and so does this — the stroke is on screen
// while the outline is still travelling, which is what the 0.01 s opacity step means there.

/** Seconds between consecutive shapes — the upstream demo's `i * 0.5`. */
const STEP_S = 0.5;
const DRAW_S = 1.5;

/** The reference's static shape style, kept as style (not attributes) exactly as it is there. */
const shapeStyle = {
  strokeWidth: 10,
  strokeLinecap: "round",
  fill: "transparent",
} as const;

/** True when the engine can measure path length — a browser can; jsdom cannot. */
function canMeasurePath(): boolean {
  if (typeof document === "undefined") return false;
  const probe = document.createElementNS("http://www.w3.org/2000/svg", "path");
  return typeof probe.getTotalLength === "function";
}

const measurable = canMeasurePath();

type Geometry =
  | { readonly tag: "circle"; readonly cx: number; readonly cy: number; readonly r: number }
  | { readonly tag: "line"; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }
  | { readonly tag: "rect"; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly rx?: number };

interface ShapeCommon {
  readonly color: string;
  /** The upstream `custom`: this shape waits `custom * STEP_S` before it draws. */
  readonly custom: number;
}

type ShapeProps = ShapeCommon & Geometry;

/**
 * One drawing element, with its own pathLength facade.
 *
 * The facade lives here rather than in the parent because that is what it is: per-element
 * state the stage writes to. The effect arms one `animate()` at this shape's own delay, so
 * the stagger is a property of the element, not a schedule the parent keeps.
 *
 * In jsdom — no getTotalLength — the stage refuses a drawing track outright, so the element
 * is the same geometry drawn on: nothing to measure, nothing refused, and the mount test
 * still proves the tree renders.
 */
function Shape(props: ShapeProps): JSX.Element {
  const { color, custom, ...geometry } = props;
  const pathLength = useMotionValue(0);
  // The reference's derivation: opacity is a reading of the draw, not its own timeline.
  // 0.1 rather than 0.3 of the way through so the colour is on screen by the first frames.
  const opacity = useTransform(pathLength, [0, 0.1], [0, 1]);

  useEffect(() => {
    if (!measurable) return;
    // A timer, not `animate`'s delay: the facade overload of animate() carries duration and
    // ease only, so the stagger waits outside the motion. The stop() in cleanup is what keeps
    // a remount from leaving a start armed for a facade nobody is watching.
    let running: { stop(): void } | null = null;
    const timer = setTimeout(() => {
      running = animate(pathLength, 1, { duration: DRAW_S, ease: "easeInOut" });
    }, custom * STEP_S * 1000);
    return () => {
      clearTimeout(timer);
      running?.stop();
    };
  }, [custom, pathLength]);

  if (!measurable) {
    if (geometry.tag === "circle") {
      const { tag: _t, cx, cy, r } = geometry;
      return <circle cx={cx} cy={cy} r={r} stroke={color} style={shapeStyle} />;
    }
    if (geometry.tag === "line") {
      const { tag: _t, x1, y1, x2, y2 } = geometry;
      return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} style={shapeStyle} />;
    }
    const { tag: _t, x, y, width, height, rx } = geometry as Extract<Geometry, { tag: "rect" }>;
    return <rect x={x} y={y} width={width} height={height} rx={rx} stroke={color} style={shapeStyle} />;
  }

  const style = { ...shapeStyle, pathLength, opacity };
  if (geometry.tag === "circle") {
    const { tag: _t, cx, cy, r } = geometry;
    return <motion.circle cx={cx} cy={cy} r={r} stroke={color} style={style as never} />;
  }
  if (geometry.tag === "line") {
    const { tag: _t, x1, y1, x2, y2 } = geometry;
    return <motion.line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} style={style as never} />;
  }
  const { tag: _t, x, y, width, height, rx } = geometry as Extract<Geometry, { tag: "rect" }>;
  return <motion.rect x={x} y={y} width={width} height={height} rx={rx} stroke={color} style={style as never} />;
}

type ShapeSpec = Geometry & { readonly id: string; readonly color: string; readonly custom: number };

/** The grid, in the upstream demo's order and with its own `custom` numbers. */
const GRID: readonly ShapeSpec[] = [
  { id: "c1", tag: "circle", cx: 100, cy: 100, r: 80, color: "#ff0088", custom: 1 },
  { id: "l1", tag: "line", x1: 220, y1: 30, x2: 360, y2: 170, color: "#4ff0b7", custom: 2 },
  { id: "l2", tag: "line", x1: 220, y1: 170, x2: 360, y2: 30, color: "#4ff0b7", custom: 2.5 },
  { id: "r1", tag: "rect", x: 410, y: 30, width: 140, height: 140, rx: 20, color: "#0d63f8", custom: 3 },
  { id: "c2", tag: "circle", cx: 100, cy: 300, r: 80, color: "#0d63f8", custom: 2 },
  { id: "l3", tag: "line", x1: 220, y1: 230, x2: 360, y2: 370, color: "#ff0088", custom: 3 },
  { id: "l4", tag: "line", x1: 220, y1: 370, x2: 360, y2: 230, color: "#ff0088", custom: 3.5 },
  { id: "r2", tag: "rect", x: 410, y: 230, width: 140, height: 140, rx: 20, color: "#4ff0b7", custom: 4 },
  { id: "c3", tag: "circle", cx: 100, cy: 500, r: 80, color: "#4ff0b7", custom: 3 },
  { id: "l5", tag: "line", x1: 220, y1: 430, x2: 360, y2: 570, color: "#0d63f8", custom: 4 },
  { id: "l6", tag: "line", x1: 220, y1: 570, x2: 360, y2: 430, color: "#0d63f8", custom: 4.5 },
  { id: "r3", tag: "rect", x: 410, y: 430, width: 140, height: 140, rx: 20, color: "#ff0088", custom: 5 },
];

function Demo(): JSX.Element {
  return (
    <div data-example="compat-svg-shapes">
      <svg
        width="600"
        height="600"
        viewBox="0 0 600 600"
        style={{ display: "block", margin: "0 auto", maxWidth: "80vw" }}
      >
        {GRID.map(({ id, color, custom, ...geometry }) => (
          <Shape key={id} {...geometry} color={color} custom={custom} />
        ))}
      </svg>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-svg-shapes",
  group: "compat",
  title: "Twelve SVG shapes drawing on a stagger",
  blurb:
    "Motion's Path drawing example: twelve primitives, one pathLength facade each, the stagger applied to the drawing channel itself.",
  tryThis: [
    "Watch the three motifs repeat in different colours on the same schedule",
    "Each shape draws its stroke from one end to the other, never appearing whole",
    "Replay in the frame's toolbar to run the whole stagger again from zero",
  ],
  uses: [
    "motion.circle / motion.line / motion.rect SVG stage",
    "pathLength drawing channel via style=({ pathLength })",
    "useMotionValue facades as drawing tracks",
    "useTransform(pathLength, ...) as the derived fade",
    "stroke dash arithmetic from getTotalLength()",
  ],
  Component: Demo,
};
