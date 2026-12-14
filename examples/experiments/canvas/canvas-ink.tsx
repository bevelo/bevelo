import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type PointerEvent as ReactPointerEvent } from "react";
import {
  buildSamples,
  createInkRenderer,
  createLiveStroke,
  erasePixels,
  expandToGroups,
  fillRegion,
  INK_BRUSH_ORDER,
  INK_BRUSHES,
  inkInputsFromPointer,
  lassoTakesStroke,
  recolorStrokes,
  removeStrokes,
  selectionOutline,
  requestInkGpu,
  snapToRuler,
  strokeFillBarrier,
  strokesTouchedBy,
  transformStrokes,
  type BrushId,
  type InkFill,
  type InkGpu,
  type InkInput,
  type InkLiveStroke,
  type InkRenderer,
  type InkRuler,
  type InkStroke,
  type Point,
} from "@bevelo/ink";
import type { Experiment } from "../types";

// A drawing board on @bevelo/ink alone. The host owns everything ink leaves to it: the arrays of
// strokes and fills, the camera, the tool, and the frame loop; ink turns pointer samples into
// strokes, paints them through a cache, and answers the fill, lasso and eraser questions.
//
// What is worth watching:
//  - the readout. A repaint draws every stroke from its cached raster, so its cost follows the
//    stroke count, not their length or brush; drawing a stroke paints only its new samples.
//  - GPU and 2D. The switch rebuilds the renderer with or without WebGL2; the strokes look the same.
//  - zoom (Ctrl/⌘ + wheel). Strokes stay put at the old sharpness for a frame or two and sharpen
//    as the renderer re-rasterises a few per frame, rather than stalling one frame for all of them.
//
// Rejected alternative: one canvas per stroke in the DOM. Hundreds of layers composite slower than
// one canvas drawing hundreds of cached images, and lose multiply blending between strokes.

type Tool = BrushId | "fill" | "lasso" | "erase-pixel" | "erase-object";

const COLORS = ["#1c1c1e", "#d0312d", "#f08a24", "#4b5563", "#2e9e5b", "#2f6fdf", "#7b4bc4", "#ffffff"] as const;

interface Camera {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

interface Stats {
  readonly frameMs: number;
  readonly cacheMb: number;
  readonly strokes: number;
  readonly backend: string;
}

let nextId = 0;
const newId = (prefix: string) => `${prefix}${(nextId += 1)}`;

/** A sample drawing in every brush, so the board opens with something to look at. */
function sampleStrokes(): InkStroke[] {
  return INK_BRUSH_ORDER.map((brush, row) => {
    const inputs: InkInput[] = [];
    for (let i = 0; i <= 80; i += 1) {
      const t = i / 80;
      inputs.push({ x: 60 + t * 520, y: 70 + row * 70 + Math.sin(t * Math.PI * 3) * 18, time: i * 9, pressure: 0.35 + Math.sin(t * Math.PI) * 0.55 });
    }
    const definition = INK_BRUSHES[brush];
    const size = definition.sizes[2] ?? definition.defaultSize;
    return {
      id: newId("s"), brush, color: COLORS[row % 7 === 0 && row > 0 ? 5 : row % 7]!, opacity: definition.defaultOpacity, size, nibAngle: Math.PI / 4, seed: row + 1,
      samples: buildSamples(inputs, definition, size),
    };
  });
}

function InkBoard(): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState<string>(COLORS[5]);
  // Undefined until the slider moves: each brush starts at its own default size.
  const [sizeIndex, setSizeIndex] = useState<number | undefined>(undefined);
  const [gpuOn, setGpuOn] = useState(true);
  const [rulerOn, setRulerOn] = useState(false);
  const [stats, setStats] = useState<Stats>({ frameMs: 0, cacheMb: 0, strokes: 0, backend: "canvas2d" });

  const strokes = useRef<InkStroke[]>(sampleStrokes());
  const fills = useRef<InkFill[]>([]);
  const selection = useRef<Set<string>>(new Set());
  const camera = useRef<Camera>({ x: 0, y: 0, zoom: 1 });
  const live = useRef<InkLiveStroke | undefined>(undefined);
  const drag = useRef<{ kind: "lasso" | "move" | "erase"; points: Point[]; last: Point } | undefined>(undefined);
  const ruler = useRef<InkRuler>({ center: { x: 420, y: 640 }, angle: -0.12, length: 700 });
  const frame = useRef(0);

  // WebGPU where the browser has it, else WebGL2; the first frames paint with Canvas2D while the
  // device starts.
  const [gpu, setGpu] = useState<InkGpu | undefined>(undefined);
  useEffect(() => {
    let current = true;
    void requestInkGpu().then((made) => { if (current) setGpu(made); });
    return () => { current = false; };
  }, []);
  const renderer = useMemo<InkRenderer>(() => {
    return createInkRenderer({ gpu: gpuOn && gpu !== undefined ? gpu : false });
  }, [gpuOn, gpu]);
  const liveGpu = gpuOn ? gpu : undefined;

  const toWorld = useCallback((clientX: number, clientY: number): Point => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const cam = camera.current;
    return { x: (clientX - rect.left) / cam.zoom + cam.x, y: (clientY - rect.top) / cam.zoom + cam.y };
  }, []);

  const paint = useCallback(() => {
    frame.current = 0;
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const ctx = canvas.getContext("2d")!;
    const dpr = globalThis.devicePixelRatio || 1;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const started = performance.now();
    const cam = camera.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#fbfaf7";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * cam.zoom, 0, 0, dpr * cam.zoom, -cam.x * dpr * cam.zoom, -cam.y * dpr * cam.zoom);
    const view = { x: cam.x, y: cam.y, width: width / cam.zoom, height: height / cam.zoom };
    renderer.drawFills(ctx, fills.current, view);
    const stale = renderer.draw(ctx, strokes.current, view);
    live.current?.draw(ctx);
    if (live.current?.animating === true) schedule();

    if (selection.current.size > 0) {
      const picked = strokes.current.filter((s) => selection.current.has(s.id));
      const outline = selectionOutline(picked.map((s) => ({ path: s.samples })), { gap: 6 / cam.zoom, cell: 1.5 / cam.zoom });
      if (outline !== undefined) {
        ctx.save();
        ctx.lineWidth = 1.5 / cam.zoom;
        ctx.setLineDash([6 / cam.zoom, 4 / cam.zoom]);
        ctx.strokeStyle = "#2f6fdf";
        ctx.beginPath();
        for (const ring of outline.rings) {
          ring.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.closePath();
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    const lasso = drag.current;
    if (lasso?.kind === "lasso" && lasso.points.length > 1) {
      ctx.save();
      ctx.lineWidth = 1.5 / cam.zoom;
      ctx.setLineDash([4 / cam.zoom, 4 / cam.zoom]);
      ctx.strokeStyle = "#555";
      ctx.beginPath();
      lasso.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();
    }
    if (rulerOn) {
      const r = ruler.current;
      ctx.save();
      ctx.translate(r.center.x, r.center.y);
      ctx.rotate(r.angle);
      ctx.fillStyle = "rgba(120,120,128,0.18)";
      ctx.strokeStyle = "rgba(60,60,67,0.5)";
      ctx.lineWidth = 1 / cam.zoom;
      ctx.fillRect(-r.length / 2, 0, r.length, 56);
      ctx.strokeRect(-r.length / 2, 0, r.length, 56);
      for (let x = -r.length / 2; x <= r.length / 2; x += 20) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, x % 100 === 0 ? 16 : 8);
        ctx.stroke();
      }
      ctx.restore();
    }
    const frameMs = performance.now() - started;
    setStats({ frameMs, cacheMb: renderer.bytes / 1048576, strokes: strokes.current.length, backend: renderer.backend });
    if (stale) schedule();
  }, [renderer, rulerOn]);

  const schedule = useCallback(() => {
    if (frame.current === 0) frame.current = requestAnimationFrame(paint);
  }, [paint]);

  useEffect(() => {
    schedule();
    const onResize = () => schedule();
    globalThis.addEventListener("resize", onResize);
    return () => globalThis.removeEventListener("resize", onResize);
  }, [schedule]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const cam = camera.current;
      if (event.ctrlKey || event.metaKey) {
        const anchor = toWorld(event.clientX, event.clientY);
        const zoom = Math.min(8, Math.max(0.1, cam.zoom * Math.exp(-event.deltaY * 0.01)));
        const rect = canvas.getBoundingClientRect();
        camera.current = { zoom, x: anchor.x - (event.clientX - rect.left) / zoom, y: anchor.y - (event.clientY - rect.top) / zoom };
      } else {
        camera.current = { ...cam, x: cam.x + event.deltaX / cam.zoom, y: cam.y + event.deltaY / cam.zoom };
      }
      schedule();
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [schedule, toWorld]);

  const brushSize = (brush: BrushId) => {
    const sizes = INK_BRUSHES[brush].sizes;
    return (sizeIndex === undefined ? undefined : sizes[Math.min(sizeIndex, sizes.length - 1)]) ?? INK_BRUSHES[brush].defaultSize;
  };

  const snapped = (inputs: InkInput[]): InkInput[] => {
    if (!rulerOn) return inputs;
    return inputs.map((input) => {
      const at = snapToRuler(input, ruler.current, 24 / camera.current.zoom);
      return at === undefined ? input : { ...input, ...at };
    });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const at = toWorld(event.clientX, event.clientY);
    if (tool === "fill") {
      const region = fillRegion(at, strokes.current.map(strokeFillBarrier));
      if (region !== undefined) fills.current = [...fills.current, { id: newId("f"), color, opacity: 0.9, ...region }];
      schedule();
      return;
    }
    if (tool === "lasso") {
      const insideSelection = selection.current.size > 0 && strokesTouchedBy(strokes.current.filter((s) => selection.current.has(s.id)), [at], 14 / camera.current.zoom).length > 0;
      drag.current = insideSelection ? { kind: "move", points: [at], last: at } : { kind: "lasso", points: [at], last: at };
      if (!insideSelection) selection.current = new Set();
      schedule();
      return;
    }
    if (tool === "erase-pixel" || tool === "erase-object") {
      drag.current = { kind: "erase", points: [at], last: at };
      eraseAlong([at]);
      return;
    }
    selection.current = new Set();
    live.current = createLiveStroke({
      brush: tool, color, opacity: INK_BRUSHES[tool].defaultOpacity, size: brushSize(tool), nibAngle: Math.PI / 4,
      seed: Math.floor(Math.random() * 2 ** 31), scale: camera.current.zoom * (globalThis.devicePixelRatio || 1),
      ...(liveGpu === undefined ? {} : { gpu: liveGpu }),
    });
    live.current.add(...snapped(inkInputsFromPointer(event.nativeEvent, toWorld)));
    schedule();
  };

  const eraseAlong = (path: Point[]) => {
    const radius = 10 / camera.current.zoom;
    if (tool === "erase-object") {
      const hit = strokesTouchedBy(strokes.current, path, radius);
      if (hit.length > 0) strokes.current = removeStrokes(strokes.current, hit);
    } else {
      strokes.current = erasePixels(strokes.current, { id: newId("e"), path, width: radius * 2 });
    }
    schedule();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (live.current !== undefined) {
      live.current.add(...snapped(inkInputsFromPointer(event.nativeEvent, toWorld)));
      schedule();
      return;
    }
    const state = drag.current;
    if (state === undefined) return;
    const at = toWorld(event.clientX, event.clientY);
    if (state.kind === "lasso") state.points.push(at);
    if (state.kind === "erase") eraseAlong([state.last, at]);
    if (state.kind === "move") {
      const matrix = { a: 1, b: 0, c: 0, d: 1, e: at.x - state.last.x, f: at.y - state.last.y };
      strokes.current = transformStrokes(strokes.current, selection.current, matrix);
    }
    state.last = at;
    schedule();
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (live.current !== undefined) {
      const done = live.current.finish(newId("s"), snapped(inkInputsFromPointer(event.nativeEvent, toWorld)));
      live.current = undefined;
      if (done !== undefined) strokes.current = [...strokes.current, done];
    }
    const state = drag.current;
    drag.current = undefined;
    if (state?.kind === "lasso" && state.points.length > 2) {
      const taken = strokes.current.filter((s) => lassoTakesStroke(state.points, s)).map((s) => s.id);
      selection.current = expandToGroups(strokes.current, taken);
    }
    renderer.retain(strokes.current);
    schedule();
  };

  const recolorSelection = (next: string) => {
    setColor(next);
    if (selection.current.size === 0) return;
    strokes.current = recolorStrokes(strokes.current, selection.current, next);
    schedule();
  };

  const deleteSelection = () => {
    strokes.current = removeStrokes(strokes.current, selection.current);
    selection.current = new Set();
    renderer.retain(strokes.current);
    schedule();
  };

  const stress = () => {
    const extra: InkStroke[] = [];
    for (let n = 0; n < 200; n += 1) {
      const brush = INK_BRUSH_ORDER[n % INK_BRUSH_ORDER.length]!;
      const inputs: InkInput[] = [];
      const ox = 700 + (n % 20) * 60, oy = 60 + Math.floor(n / 20) * 60;
      for (let i = 0; i <= 40; i += 1) inputs.push({ x: ox + i * 1.2, y: oy + Math.sin(i / 4 + n) * 14, time: i * 8, pressure: 0.6 });
      const size = INK_BRUSHES[brush].defaultSize;
      extra.push({ id: newId("s"), brush, color: COLORS[n % 7]!, opacity: INK_BRUSHES[brush].defaultOpacity, size, nibAngle: 0.6, seed: n, samples: buildSamples(inputs, INK_BRUSHES[brush], size) });
    }
    strokes.current = [...strokes.current, ...extra];
    schedule();
  };

  useEffect(() => schedule(), [rulerOn, gpuOn, schedule]);

  const tools: readonly { id: Tool; label: string }[] = [
    ...INK_BRUSH_ORDER.map((id) => ({ id, label: INK_BRUSHES[id].label })),
    { id: "fill", label: "Fill" },
    { id: "lasso", label: "Lasso" },
    { id: "erase-pixel", label: "Pixel eraser" },
    { id: "erase-object", label: "Object eraser" },
  ];

  return (
    <div className="canvas-ink" data-example="canvas-ink" data-testid="canvas-ink">
      <div className="canvas-ink__toolbar" role="toolbar" aria-label="Ink tools">
        {tools.map((t) => (
          <button key={t.id} type="button" aria-pressed={tool === t.id} onClick={() => { setTool(t.id); setSizeIndex(undefined); }}>
            {t.label}
          </button>
        ))}
        <span className="canvas-ink__sep" />
        {COLORS.map((c) => (
          <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={color === c} className="canvas-ink__swatch" style={{ background: c }} onClick={() => recolorSelection(c)} />
        ))}
        <label>
          Size
          <input type="range" min={0} max={4} value={sizeIndex ?? Math.max(0, tool in INK_BRUSHES ? INK_BRUSHES[tool as BrushId].sizes.indexOf(INK_BRUSHES[tool as BrushId].defaultSize) : 2)} onChange={(e) => setSizeIndex(Number(e.target.value))} />
        </label>
        <button type="button" aria-pressed={rulerOn} onClick={() => setRulerOn((v) => !v)}>Ruler</button>
        <button type="button" aria-pressed={gpuOn} onClick={() => setGpuOn((v) => !v)}>GPU</button>
        <button type="button" onClick={deleteSelection}>Delete selection</button>
        <button type="button" onClick={stress}>+200 strokes</button>
      </div>
      <canvas
        ref={canvasRef}
        className="canvas-ink__surface"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      <output className="canvas-ink__stats" data-testid="canvas-ink-stats">
        {stats.strokes} strokes · repaint {stats.frameMs.toFixed(1)} ms · cache {stats.cacheMb.toFixed(1)} MB · {stats.backend === "webgpu" ? "WebGPU" : stats.backend === "webgl2" ? "WebGL2" : "Canvas2D"}
      </output>
    </div>
  );
}

export const experiment: Experiment = {
  id: "canvas-ink",
  group: "canvas",
  title: "Ink brushes",
  blurb: "Eight brushes, paint-bucket fill, lasso, pixel and object erasers and a ruler, painted through a byte-bounded raster cache on WebGPU, WebGL2 or Canvas2D.",
  tryThis: [
    "Draw with each brush; with a stylus, press harder and tilt the pencil.",
    "Pick Fill and click inside a closed shape: the paint tucks under the ink.",
    "Lasso a few strokes, drag them, then click a colour to recolour them.",
    "Press +200 strokes, then Ctrl/⌘ + wheel to zoom and watch the repaint time.",
    "Turn GPU off and on: the strokes look the same.",
  ],
  uses: ["createLiveStroke", "createInkRenderer", "requestInkGpu", "fillRegion", "lassoTakesStroke", "erasePixels", "strokesTouchedBy", "selectionOutline", "snapToRuler"],
  Component: InkBoard,
};
