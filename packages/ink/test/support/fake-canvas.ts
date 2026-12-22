// A recording stand-in for canvases in Node: enough of the 2D API for the live layer, with every
// call logged so tests can count what a frame painted.

import type { InkCanvas, InkCanvasFactory } from "../../src/live/surface";

export interface Recorded {
  readonly op: string;
  readonly args: readonly unknown[];
}

class FakePath {
  readonly ops: string[] = [];
  moveTo() { this.ops.push("moveTo"); }
  lineTo() { this.ops.push("lineTo"); }
  closePath() { this.ops.push("closePath"); }
  ellipse() { this.ops.push("ellipse"); }
}

export function installPath2D(): void {
  (globalThis as { Path2D?: unknown }).Path2D ??= FakePath;
}

export function fakeContext(log: Recorded[], canvas: { width: number; height: number }) {
  let transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const stack: (typeof transform)[] = [];
  const record = (op: string) => (...args: unknown[]) => { log.push({ op, args }); };
  const ctx = {
    canvas,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    fillStyle: "#000" as unknown,
    strokeStyle: "#000" as unknown,
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => { transform = { a, b, c, d, e, f }; },
    getTransform: () => ({ ...transform }),
    save: () => { stack.push(transform); },
    restore: () => { transform = stack.pop() ?? transform; },
    fill: record("fill"),
    fillRect: record("fillRect"),
    clearRect: record("clearRect"),
    stroke: record("stroke"),
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    drawImage: record("drawImage"),
    createPattern: () => ({ setTransform: () => {} }),
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: record("putImageData"),
  };
  return ctx;
}

/** A canvas factory whose canvases log into `log`; `made` counts canvases created. */
export function fakeFactory(log: Recorded[] = []): { factory: InkCanvasFactory; log: Recorded[]; made: { count: number; pixels: number } } {
  const made = { count: 0, pixels: 0 };
  const factory: InkCanvasFactory = (width, height) => {
    made.count += 1;
    made.pixels += width * height;
    const canvas: { width: number; height: number; getContext: (kind: string) => unknown } = {
      width, height,
      getContext: (kind) => (kind === "2d" ? context : null),
    };
    const context = fakeContext(log, canvas);
    return canvas as unknown as InkCanvas;
  };
  return { factory, log, made };
}
