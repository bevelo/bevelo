import { useEffect, useRef, useState, type JSX } from "react";
import { createFrameLoop } from "@bevelo/runtime";
import { createSvgStage } from "@bevelo/motion";
import type { Policy, Stage, Track } from "@bevelo/motion";
import type { Experiment } from "../types";

// An SVG stage is the same track/segment/policy machinery bound to a different sink: the
// drawing channels (pathLength, pathOffset, pathSpacing) are a family of their own, because
// a dash is neither an attribute of the element nor a CSS property a host would name. The
// stage owns the arithmetic from a fraction of the path's own length.
//
// A path length is needed to compute a dash. The browser answers getTotalLength(); jsdom
// and a server render do not, and the honest fallback is { length } — a documented value,
// not a guess.

interface DrawingDefinition {
  readonly id: string;
  readonly title: string;
  readonly hint: string;
  readonly viewBox: string;
  readonly path: string;
  /** Fallback length in user units, for an engine with no getTotalLength. Always generous. */
  readonly length: number;
  /** Where this path starts on the shared progress: a stagger over one number. */
  readonly start: number;
  readonly span: number;
}

const DRAWINGS: readonly DrawingDefinition[] = [
  {
    id: "chart",
    title: "A chart line",
    hint: "pathLength 0 to 1",
    viewBox: "0 0 320 160",
    path: "M 18 128 C 58 128, 74 66, 112 62 S 166 106, 206 76 S 258 30, 302 44",
    length: 460,
    start: 0,
    span: 1,
  },
  {
    id: "check",
    title: "A check mark",
    hint: "starts once the line is a third drawn",
    viewBox: "0 0 320 160",
    path: "M 108 84 L 146 122 L 218 42",
    length: 260,
    start: 0.22,
    span: 0.5,
  },
  {
    id: "signature",
    title: "A signature",
    hint: "starts last, finishes with the line",
    viewBox: "0 0 320 160",
    path: "M 36 112 C 58 34, 82 136, 104 78 C 120 34, 132 122, 152 90 C 172 54, 188 112, 208 76 C 228 40, 248 100, 280 64",
    length: 580,
    start: 0.46,
    span: 0.54,
  },
];

const DRAW: Policy = { type: "tween", durationMs: 700, ease: "easeInOut" };

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** The shared progress as this path reads it: an intent, not a second animation. */
function progressFor(drawing: DrawingDefinition, progress: number): number {
  return clamp01((progress - drawing.start) / drawing.span);
}

interface DrawingHandle {
  readonly drawing: DrawingDefinition;
  readonly stage: Stage;
  readonly track: Track;
}

function Demo(): JSX.Element {
  const [progress, setProgress] = useState(0.34);
  const pathRefs = useRef(new Map<string, SVGPathElement>());
  const refCache = useRef(new Map<string, (element: SVGPathElement | null) => void>());
  const handlesRef = useRef<readonly DrawingHandle[]>([]);
  const loopRef = useRef<ReturnType<typeof createFrameLoop> | null>(null);

  useEffect(() => {
    const loop = createFrameLoop();
    loopRef.current = loop;
    const handles: DrawingHandle[] = [];
    for (const drawing of DRAWINGS) {
      const element = pathRefs.current.get(drawing.id);
      if (element === undefined) continue;
      // A stage per path: one sink, one length, one track. The length is read once, because
      // getTotalLength is geometry, not layout, but it is still not a per-frame read.
      const stage = createSvgStage(element, { frame: loop, length: drawing.length, name: drawing.id });
      const track = stage.track({
        name: "pathLength",
        role: "other",
        policy: DRAW,
        intent: () => progressFor(drawing, progressRef.current),
      });
      handles.push({ drawing, stage, track });
    }
    handlesRef.current = handles;
    return () => {
      handlesRef.current = [];
      loopRef.current = null;
      for (const handle of handles) handle.stage.dispose();
      loop.dispose();
    };
  }, []);

  // The intent reads this, not the render's closure: the stage outlives the render, and a
  // track registered once must not be re-registered to see a new progress.
  const progressRef = useRef(progress);
  useEffect(() => {
    progressRef.current = progress;
    for (const handle of handlesRef.current) handle.stage.request();
  }, [progress]);

  /**
   * The slider is a scrub, so it jumps: the value under the thumb is the value on screen,
   * not something travelling towards it. The button is the other half of the same API — it
   * changes the intent and lets the tween travel, which is why "draw again" is an animation
   * and dragging the slider is not.
   */
  const scrub = (next: number): void => {
    setProgress(next);
    for (const handle of handlesRef.current) {
      handle.track.jump(progressFor(handle.drawing, next));
      handle.stage.request();
    }
  };

  const drawAgain = (): void => {
    const loop = loopRef.current;
    // Snap to nothing first: a jump is a gesture write, so the redraw starts at zero
    // instead of travelling backwards from wherever the last scrub left it.
    for (const handle of handlesRef.current) {
      handle.track.jump(0);
      handle.stage.request();
    }
    setProgress(0);
    if (loop === null) return;
    // One frame later, the intent becomes "drawn": the track travels on its policy. Using
    // the loop's own clock keeps the redraw on the same frame the engine samples on.
    loop.scheduler.request(() => setProgress(1));
  };

  const pathRefFor = (id: string): ((element: SVGPathElement | null) => void) => {
    const cached = refCache.current.get(id);
    if (cached !== undefined) return cached;
    const callback = (element: SVGPathElement | null): void => {
      if (element === null) {
        pathRefs.current.delete(id);
        return;
      }
      pathRefs.current.set(id, element);
    };
    refCache.current.set(id, callback);
    return callback;
  };

  const percentOf = (drawing: DrawingDefinition): number => Math.round(progressFor(drawing, progress) * 100);

  return (
    <div data-example="motion-svg-path">
      <div data-slot="m-controls">
        <label data-slot="m-slider-label">
          progress
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(progress * 100)}
            onChange={(event) => scrub(Number(event.currentTarget.value) / 100)}
            aria-label="Draw progress"
          />
        </label>
        <button type="button" data-slot="m-action" onClick={drawAgain}>
          Draw again
        </button>
        <output data-slot="m-readout">{Math.round(progress * 100)}%</output>
      </div>
      <div data-slot="m-drawings">
        {DRAWINGS.map((drawing) => (
          <figure key={drawing.id} data-slot="m-drawing" data-drawing={drawing.id}>
            <svg data-slot="m-canvas" viewBox={drawing.viewBox} role="img" aria-label={drawing.title}>
              <line data-slot="m-baseline" x1="16" y1="134" x2="304" y2="134" />
              <path ref={pathRefFor(drawing.id)} data-slot="m-path" d={drawing.path} />
            </svg>
            <figcaption data-slot="m-caption">
              <strong data-slot="m-drawing-title">{drawing.title}</strong>
              <span data-slot="m-drawing-hint">
                {drawing.hint} · {percentOf(drawing)}% drawn
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
      <p data-slot="m-note">
        The slider jumps each path straight to its value; Draw again changes the intent and lets the 700 ms tween travel.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-svg-path",
  group: "motion",
  title: "A line that draws itself",
  blurb: "Three paths share one progress number; each stage turns its fraction into a stroke dash in the path's own units.",
  tryThis: [
    "Drag the slider to scrub all three paths",
    "Press Draw again and watch the stagger",
    "Scrub to 70%, then press Draw again mid-way",
  ],
  uses: ["createSvgStage", "pathLength", "stage.track"],
  Component: Demo,
};
