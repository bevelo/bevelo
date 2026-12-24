// @vitest-environment jsdom
// Elements that paint past their bounds: a partial repaint must leave the same picture as a whole one.

import { describe, expect, it } from "vite-plus/test";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { createCanvasEngine } from "../src/engine";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import type { Camera } from "../src/types";

const SIZE = 48;

interface Card extends MemoryElement {
  readonly shadow: number;
}

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** A canvas that keeps one value per pixel, for axis-aligned fills only. */
function pixelCanvas(): { readonly canvas: HTMLCanvasElement; readonly pixels: () => string } {
  const canvas = window.document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  let grid: string[] = Array.from({ length: SIZE * SIZE }, () => ".");
  let state = { scale: 1, x: 0, y: 0, clip: { left: 0, top: 0, right: SIZE, bottom: SIZE } as Box };
  const stack: (typeof state)[] = [];
  let path: Box = state.clip;
  const toDevice = (x: number, y: number, width: number, height: number): Box => ({
    left: Math.round(x * state.scale + state.x),
    top: Math.round(y * state.scale + state.y),
    right: Math.round((x + width) * state.scale + state.x),
    bottom: Math.round((y + height) * state.scale + state.y),
  });
  const within = (a: Box, b: Box): Box => ({
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  });
  const put = (box: Box, value: string): void => {
    const area = within(box, state.clip);
    for (let y = area.top; y < area.bottom; y += 1) for (let x = area.left; x < area.right; x += 1) grid[y * SIZE + x] = value;
  };
  const ctx = {
    fillStyle: "",
    save: () => void stack.push({ ...state }),
    restore: () => {
      state = stack.pop() ?? state;
    },
    setTransform: (a: number, _b: number, _c: number, _d: number, e: number, f: number) => {
      state = { ...state, scale: a, x: e, y: f };
    },
    translate: (x: number, y: number) => {
      state = { ...state, x: state.x + x * state.scale, y: state.y + y * state.scale };
    },
    scale: (by: number) => {
      state = { ...state, scale: state.scale * by };
    },
    beginPath: () => undefined,
    rect: (x: number, y: number, width: number, height: number) => {
      path = toDevice(x, y, width, height);
    },
    clip: () => {
      state = { ...state, clip: within(state.clip, path) };
    },
    clearRect: (x: number, y: number, width: number, height: number) => put(toDevice(x, y, width, height), "."),
    fillRect(this: { fillStyle: string }, x: number, y: number, width: number, height: number) {
      put(toDevice(x, y, width, height), this.fillStyle);
    },
  };
  canvas.getContext = (() => ctx) as unknown as HTMLCanvasElement["getContext"];
  const resize = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width")!;
  Object.defineProperty(canvas, "width", {
    configurable: true,
    get: () => resize.get!.call(canvas) as number,
    set: (value: number) => {
      resize.set!.call(canvas, value);
      grid = grid.map(() => ".");
    },
  });
  return { canvas, pixels: () => grid.join("") };
}

function paintingOver(document: ReturnType<typeof memoryDocument<Card>>, camera: Camera) {
  const { canvas, pixels } = pixelCanvas();
  const engine = createCanvasEngine<Card>({
    document,
    canvas,
    camera,
    renderer: {
      draw(ctx, { id, bounds, shadow }) {
        ctx.fillStyle = id.toLowerCase();
        ctx.fillRect(bounds.x - shadow, bounds.y - shadow, bounds.width + shadow * 2, bounds.height + shadow * 2);
        ctx.fillStyle = id.toUpperCase();
        ctx.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
      },
    },
    paintsOutside: { reach: () => 12, by: (element) => element.shadow },
  });
  return { canvas, engine, pixels };
}

const at = gen.record({ x: gen.int(-30, 60), y: gen.int(-30, 60) });
const camera = gen.record({
  scale: gen.pick([0.5, 1, 2] as const),
  offset: gen.record({ x: gen.int(-20, 20), y: gen.int(-20, 20) }),
});
const index = gen.int(0, 5);
const move = gen.record({ kind: gen.constant("move" as const), index, at });
const step = gen.oneOf(
  move,
  move,
  move,
  gen.record({ kind: gen.constant("shadow" as const), index, shadow: gen.int(0, 12) }),
  gen.record({ kind: gen.constant("remove" as const), index }),
  gen.record({ kind: gen.constant("camera" as const), camera }),
);

describe("paintsOutside", () => {
  it("leaves the picture a whole repaint would, whatever changed", () => {
    forall(
      gen.record({
        cards: gen.array(gen.record({ at, shadow: gen.int(0, 12) }), 6, 6),
        start: camera,
        steps: gen.array(gen.record({ change: step, painted: gen.bool() }), 0, 24),
      }),
      ({ cards, start, steps }) => {
        const document = memoryDocument<Card>({
          elements: cards.map((card, position) => ({
            id: "abcdef"[position]!,
            order: "abcdef"[position]!,
            bounds: { ...card.at, width: 8, height: 8 },
            shadow: card.shadow,
          })),
        });
        const kept = paintingOver(document, start);
        kept.engine.paint();
        for (const { change, painted } of steps) {
          if (change.kind === "camera") kept.engine.setCamera(change.camera);
          else {
            const id = "abcdef"[change.index]!;
            const element = document.get(id);
            if (element === undefined) continue;
            if (change.kind === "move") document.set(id, "bounds", { ...element.bounds, ...change.at });
            else if (change.kind === "shadow") document.set(id, "shadow", change.shadow);
            else document.delete(id);
          }
          if (!painted) continue;
          kept.engine.paint();
          const fresh = paintingOver(document, kept.engine.camera());
          fresh.engine.paint();
          expect(kept.pixels()).toBe(fresh.pixels());
          fresh.engine.destroy();
        }
        kept.engine.destroy();
      },
    );
  });

  it("holds an element to the reach", () => {
    const document = memoryDocument<Card>({
      elements: [{ id: "a", order: "a", bounds: { x: 10, y: 10, width: 8, height: 8 }, shadow: 40 }],
    });
    const { engine } = paintingOver(document, { scale: 1, offset: { x: 0, y: 0 } });
    engine.paint();
    engine.invalidateElement("a");
    expect(engine.dirty().rects).toEqual([{ x: 0, y: 0, width: 30, height: 30 }]);
  });

  it("repaints the whole canvas once its backing size changes", () => {
    const document = memoryDocument<Card>({
      elements: [{ id: "a", order: "a", bounds: { x: 10, y: 10, width: 8, height: 8 }, shadow: 0 }],
    });
    const { canvas, engine, pixels } = paintingOver(document, { scale: 1, offset: { x: 0, y: 0 } });
    engine.paint();
    expect(engine.paint().rects).toBe(0);
    canvas.width = SIZE * 2;
    expect(pixels()).not.toContain("A");
    expect(engine.paint().rects).toBe(1);
    expect(pixels()).toContain("A");
  });
});
