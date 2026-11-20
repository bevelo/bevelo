import { useEffect, useRef, useState, type JSX } from "react";
import { ASCII_RAMP, BAYER_4X4, glassInkIsDark, luminance } from "./helpers";
import type { Experiment } from "../types";

// The media half: effects that read pixels. The ASCII/dither renderer samples a
// procedural image through a character ramp or a Bayer matrix; the glass panel
// samples its own backdrop to pick ink that stays legible.

/* ------------------------------------------------------------------ */
/* ASCII / ordered dither — one image, two reductions.                  */
/* ------------------------------------------------------------------ */

type DitherMode = "ascii" | "dither";

/** Paints the demo image once: a dusk gradient with a sun and ridges. */
function paintScene(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#1b2340");
  sky.addColorStop(0.55, "#7a4a6e");
  sky.addColorStop(0.8, "#e8a05c");
  sky.addColorStop(1, "#2a2138");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#ffd9a0";
  ctx.beginPath();
  ctx.arc(w * 0.62, h * 0.52, h * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#141824";
  for (let i = 0; i < 4; i++) {
    const base = h * (0.62 + i * 0.09);
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 24) {
      ctx.lineTo(x, base + Math.sin(x * 0.02 + i * 2.1) * h * 0.05);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }
}

function AsciiDither(): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<DitherMode>("ascii");
  const [mask, setMask] = useState(90);
  const [size, setSize] = useState(37);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const ctx = canvas.getContext("2d");
    if (ctx === null) return;
    // Debounce ~72ms: slider drags coalesce into one redraw.
    const timer = window.setTimeout(() => {
      const scene = document.createElement("canvas");
      scene.width = 320;
      scene.height = 200;
      const sctx = scene.getContext("2d");
      if (sctx === null) return;
      paintScene(sctx, 320, 200);
      const data = sctx.getImageData(0, 0, 320, 200).data;

      const cols = Math.max(8, Math.floor(size));
      const cellW = 320 / cols;
      const cellH = cellW * 0.5; // terminal cells are ~2:1
      const rows = Math.max(4, Math.floor(200 / cellH));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
      canvas.width = Math.min(2048, Math.floor(cols * size * dpr * 0.9));
      canvas.height = Math.floor(rows * size * 0.55 * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#0c0c10";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = `${size * 0.9}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textBaseline = "top";

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          // Average the cell's pixels.
          let sum = 0;
          let n = 0;
          const x0 = Math.floor(c * cellW);
          const x1 = Math.floor((c + 1) * cellW);
          const y0 = Math.floor(r * cellH);
          const y1 = Math.floor((r + 1) * cellH);
          for (let y = y0; y < y1; y += 2) {
            for (let x = x0; x < x1; x += 2) {
              const i = (y * 320 + x) * 4;
              sum += luminance(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
              n++;
            }
          }
          const lum = n === 0 ? 0 : sum / n;
          let glyph: string;
          let alpha = 1;
          if (mode === "ascii") {
            const idx = Math.min(ASCII_RAMP.length - 1, Math.floor(lum * ASCII_RAMP.length));
            glyph = ASCII_RAMP[idx] ?? " ";
            // The mask sets the cutoff below which cells go blank.
            if (lum * 255 < mask * 0.28) glyph = " ";
          } else {
            const threshold = (BAYER_4X4[(r % 4) * 4 + (c % 4)] ?? 0) / 16 + 0.03;
            glyph = lum > threshold ? "█" : " ";
            alpha = lum > threshold ? Math.min(1, lum * 1.6) : 0;
            if (lum * 255 < mask * 0.2) alpha = 0;
          }
          if (glyph === " ") continue;
          ctx.globalAlpha = alpha;
          // Ink follows luminance: dark scene cells stay dim, bright ones glow.
          const ink = 40 + lum * 215;
          ctx.fillStyle = `rgb(${ink * 0.75 | 0},${ink * 0.8 | 0},${ink | 0})`;
          ctx.fillText(glyph, c * size * 0.92, r * size * 0.58);
        }
      }
      ctx.globalAlpha = 1;
    }, 72);
    return () => window.clearTimeout(timer);
  }, [mode, mask, size]);

  return (
    <div data-example="fx-ascii" data-slot="fx-col">
      <div data-slot="fx-row">
        <div data-slot="fx-seg" role="group" aria-label="Render mode">
          {(["ascii", "dither"] as const).map((m) => (
            <button key={m} type="button" data-active={mode === m ? "" : undefined} onClick={() => setMode(m)}>
              {m}
            </button>
          ))}
        </div>
        <label data-slot="fx-slider">
          mask
          <input type="range" min={0} max={100} value={mask} onChange={(e) => setMask(Number(e.target.value))} />
        </label>
        <label data-slot="fx-slider">
          size
          <input type="range" min={18} max={64} value={size} onChange={(e) => setSize(Number(e.target.value))} />
        </label>
      </div>
      <canvas ref={canvasRef} data-slot="fx-ascii-canvas" aria-label="ASCII and dither rendering of a procedural dusk scene" />
    </div>
  );
}

export const asciiDither: Experiment = {
  id: "fx-ascii",
  group: "effects",
  title: "ASCII & dither",
  blurb: "One procedural scene rendered two ways: a brightness-mapped character ramp, or a 4x4 Bayer ordered dither — mask, size and mode all live.",
  tryThis: ["Switch to dither and drag mask: the threshold matrix trades detail for texture.", "Drag size: the grid re-renders after a ~72ms debounce."],
  uses: ["canvas 2d getImageData", "Bayer 4x4 matrix", "ASCII ramp", "requestAnimationFrame-free debounce"],
  Component: AsciiDither,
};

/* ------------------------------------------------------------------ */
/* Liquid glass — a panel that samples its backdrop and picks ink.     */
/* ------------------------------------------------------------------ */

function LiquidGlass(): JSX.Element {
  const wallRef = useRef<HTMLCanvasElement | null>(null);
  const glassRef = useRef<HTMLDivElement | null>(null);
  const inkRef = useRef<"dark" | "light">("dark");
  const lastFlip = useRef(0);
  const [ink, setInk] = useState<"dark" | "light">("dark");

  // Paint an animated "wallpaper" on canvas so its pixels are readable for the
  // luminance sample — a CSS gradient could not be sampled honestly.
  useEffect(() => {
    const wall = wallRef.current;
    const glass = glassRef.current;
    if (wall === null || glass === null) return;
    const ctx = wall.getContext("2d");
    if (ctx === null) return;
    let raf = 0;
    let t = 0;
    const draw = (): void => {
      t += 0.008;
      const w = wall.width;
      const h = wall.height;
      for (let i = 0; i < 5; i++) {
        const g = ctx.createRadialGradient(
          w * (0.5 + 0.35 * Math.sin(t * (0.7 + i * 0.3) + i * 1.7)),
          h * (0.5 + 0.3 * Math.cos(t * (0.5 + i * 0.22) + i)),
          10,
          w / 2,
          h / 2,
          w * 0.55,
        );
        const hue = (i * 47 + t * 20) % 360;
        g.addColorStop(0, `hsl(${hue} 70% 62%)`);
        g.addColorStop(1, "transparent");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      // Sample a 5x3 grid behind the glass panel's rect.
      const wr = wall.getBoundingClientRect();
      const gr = glass.getBoundingClientRect();
      const x0 = gr.left - wr.left;
      const y0 = gr.top - wr.top;
      const gw = gr.width;
      const gh = gr.height;
      const samples: number[] = [];
      for (let gy = 0; gy < 3; gy++) {
        for (let gx = 0; gx < 5; gx++) {
          const px = Math.floor(x0 + (gw * (gx + 0.5)) / 5);
          const py = Math.floor(y0 + (gh * (gy + 0.5)) / 3);
          const d = ctx.getImageData(px, py, 1, 1).data;
          samples.push(luminance(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0));
        }
      }
      const want = glassInkIsDark(samples, 5, 3);
      const next = want ? "dark" : "light";
      // Hysteresis: only flip when the backdrop has clearly changed, and never
      // faster than once a second — the ink must not flicker while blobs pass.
      if (next !== inkRef.current && performance.now() - lastFlip.current > 1000) {
        inkRef.current = next;
        lastFlip.current = performance.now();
        setInk(next);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div data-example="fx-glass" data-slot="fx-glass-scene">
      <canvas ref={wallRef} width={640} height={360} data-slot="fx-glass-wall" aria-hidden="true" />
      <div ref={glassRef} data-slot="fx-glass-panel" data-ink={ink}>
        <strong>Liquid glass</strong>
        <span data-slot="fx-glass-ink-note">
          {ink === "dark" ? "Backdrop reads light — ink is dark." : "Backdrop reads dark — ink is light."}
        </span>
        <span>Five layers: shadow, blur, rim, tint, ink.</span>
      </div>
    </div>
  );
}

export const liquidGlass: Experiment = {
  id: "fx-glass",
  group: "effects",
  title: "Liquid glass",
  blurb: "A glass panel floating on an animated canvas wallpaper: blur, saturation, rim light and tint — with ink that samples the backdrop and flips with hysteresis.",
  tryThis: ["Watch the ink note: it flips only after the backdrop clearly changes, never mid-blob.", "The panel reads --ui-glass-* tokens; nothing else on the page uses them."],
  uses: ["--ui-glass-* tokens", "backdrop-filter", "canvas luminance sampling", "hysteresis"],
  Component: LiquidGlass,
};
