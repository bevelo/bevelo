// A static gallery of the ten ink brushes, painted through the WebGL renderer.

import { useEffect, useRef, type JSX } from "react";
import { INK_BRUSHES, InkCanvas2DRenderer, InkWebGLRenderer, createInkWebGLRenderer, inkBrush, type InkBrushId, type InkInputPoint } from "@bevelo/ink";
import type { Experiment } from "../types";

const WIDTH = 1100;
const HEIGHT = 760;
const COLUMNS = 2;
const ROW_HEIGHT = 145;
const COLORS = ["#202124", "#40564f", "#6b4a2d", "#263d6d", "#53613c", "#34323d", "#5b2f35", "#2f5961", "#49385f", "#62432a"] as const;

function pointsFor(index: number): InkInputPoint[] {
  const column = index % COLUMNS;
  const row = Math.floor(index / COLUMNS);
  const originX = column * (WIDTH / COLUMNS) + 70;
  const originY = row * ROW_HEIGHT + 72;
  const points: InkInputPoint[] = [];
  for (let i = 0; i < 90; i += 1) {
    const t = i / 89;
    const wave = Math.sin(t * Math.PI * (1.35 + (index % 3) * 0.18));
    points.push({
      x: originX + t * 390,
      y: originY + wave * (24 + (index % 4) * 3) + Math.sin(t * Math.PI * 5) * 5,
      time: i * 8,
      pressure: 0.25 + 0.75 * Math.sin(t * Math.PI) ** 1.5,
      altitude: 0.45 + 1.05 * (0.5 + 0.5 * Math.cos(t * Math.PI * 2)),
      inputType: "pen",
    });
  }
  return points;
}

function clearWebgl(canvas: HTMLCanvasElement): void {
  const gl = canvas.getContext("webgl2") as WebGL2RenderingContext | null;
  if (gl === null) return;
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
}

function paint(canvas: HTMLCanvasElement): void {
  const ratio = Math.max(1, window.devicePixelRatio || 1);
  canvas.width = WIDTH * ratio;
  canvas.height = HEIGHT * ratio;
  canvas.style.width = WIDTH + "px";
  canvas.style.height = HEIGHT + "px";
  let webgl: InkWebGLRenderer | undefined;
  try {
    webgl = createInkWebGLRenderer(canvas);
  } catch {
    webgl = undefined;
  }
  if (webgl !== undefined) {
    clearWebgl(canvas);
    Object.keys(INK_BRUSHES).forEach((id, index) => {
      const brush = inkBrush(id as InkBrushId);
      webgl.render({
        brush: brush.id,
        color: COLORS[index % COLORS.length]!,
        width: brush.defaultWidth,
        seed: 19,
        points: pointsFor(index),
      }, brush, [ratio, 0, 0, ratio, 0, 0]);
    });
    return;
  }
  const context = canvas.getContext("2d");
  if (context === null) return;
  context.scale(ratio, ratio);
  const renderer = new InkCanvas2DRenderer();
  Object.keys(INK_BRUSHES).forEach((id, index) => {
    const brush = inkBrush(id as InkBrushId);
    renderer.render(context, {
      brush: brush.id,
      color: COLORS[index % COLORS.length]!,
      width: brush.defaultWidth,
      seed: 19,
      points: pointsFor(index),
    }, brush);
  });
}

export function InkBrushesExperiment(): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas !== null) paint(canvas);
  }, []);

  return (
    <div data-example="ink-brushes" className="ink-gallery-root">
      <div className="ink-gallery-frame">
        <canvas ref={canvasRef} className="ink-gallery-canvas" aria-label="Ten ink brush strokes rendered by WebGL" />
        {Object.keys(INK_BRUSHES).map((id, index) => {
          const brush = inkBrush(id as InkBrushId);
          const column = index % COLUMNS;
          const row = Math.floor(index / COLUMNS);
          return (
            <span
              key={brush.id}
              className="ink-gallery-label"
              style={{ left: column * (WIDTH / COLUMNS) + 70, top: row * ROW_HEIGHT + 16 }}
            >
              {brush.label}
            </span>
          );
        })}
      </div>
      <p className="board-hint">
        WebGL2 is the primary path; Canvas 2D is used only when WebGL2 is unavailable. Pressure and altitude vary
        along each fixed sample path, so crayon, pencil, chalk and calligraphy show their dynamics in one frame.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "ink-brushes",
  group: "canvas",
  title: "Ten ink brushes on WebGL",
  blurb: "Texture tiling, pressure response and nib geometry from the ink package, painted as GPU strokes.",
  tryThis: [
    "Compare pencil and crayon: both keep fixed tile aspect ratios, but pressure and tilt resolve differently.",
    "Compare pen and chalk: their start and end sections taper instead of ending as cut texture tiles.",
    "Look at calligraphy: the width changes with direction because the nib is fixed at 45 degrees.",
  ],
  uses: ["createInkWebGLRenderer", "InkCanvas2DRenderer", "INK_BRUSHES", "planInkStroke"],
  Component: InkBrushesExperiment,
};
