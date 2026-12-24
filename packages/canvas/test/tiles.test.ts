// @vitest-environment jsdom
// The tile layer: whatever changed and wherever the camera went, a rested picture is the one painted directly.

import { describe, expect, it } from "vite-plus/test";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { createCanvasEngine } from "../src/engine";
import type { CanvasEngineOptions } from "../src/engine";
import { memoryDocument } from "../src/memory";
import type { Camera } from "../src/types";
import { pixelCanvas } from "./support/pixel-canvas";
import type { Card } from "./support/pixel-canvas";

const NAMES = "abcdefghijklmnop";

function painting(document: ReturnType<typeof memoryDocument<Card>>, camera: Camera, tiles?: CanvasEngineOptions<Card>["tiles"]) {
  const { canvas, pixels } = pixelCanvas();
  const drawn: string[] = [];
  const engine = createCanvasEngine<Card>({
    document,
    canvas,
    camera,
    tiles,
    renderer: {
      draw(ctx, { id, bounds, shadow }) {
        drawn.push(id);
        ctx.fillStyle = id;
        ctx.fillRect(bounds.x - shadow, bounds.y - shadow, bounds.width + shadow * 2, bounds.height + shadow * 2);
        ctx.fillStyle = id.toUpperCase();
        ctx.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
      },
    },
    paintsOutside: { reach: () => 12, by: (element) => element.shadow },
  });
  return { drawn, engine, pixels };
}

function clocked() {
  let time = 0;
  return {
    now: () => time,
    wait: (by: number) => {
      time += by;
    },
  };
}

const SIDE = 16;
const surfaces = (made: { count: number }) => (width: number, height: number) => {
  made.count += 1;
  return pixelCanvas(width, height).canvas;
};

const at = gen.record({ x: gen.int(-40, 70), y: gen.int(-40, 70) });
const camera = gen.record({ scale: gen.pick([0.5, 1, 2] as const), offset: gen.record({ x: gen.int(-30, 30), y: gen.int(-30, 30) }) });
const index = gen.int(0, NAMES.length - 1);
const move = gen.record({ kind: gen.constant("move" as const), index, at });
const step = gen.oneOf(
  move,
  move,
  gen.record({ kind: gen.constant("shadow" as const), index, shadow: gen.int(0, 12) }),
  gen.record({ kind: gen.constant("remove" as const), index }),
  gen.record({ kind: gen.constant("camera" as const), camera }),
  gen.record({ kind: gen.constant("camera" as const), camera }),
  gen.record({ kind: gen.constant("all" as const) }),
  gen.record({ kind: gen.constant("trim" as const) }),
);

const cardsAt = (places: readonly { readonly at: { readonly x: number; readonly y: number }; readonly shadow: number }[]): Card[] =>
  places.map((place, position) => ({ id: NAMES[position]!, order: NAMES[position]!, bounds: { ...place.at, width: 8, height: 8 }, shadow: place.shadow }));

describe("tiles", () => {
  it("rest on the picture painted without them", () => {
    forall(
      gen.record({
        cards: gen.array(gen.record({ at, shadow: gen.int(0, 12) }), NAMES.length, NAMES.length),
        start: camera,
        steps: gen.array(gen.record({ change: step, frames: gen.int(0, 3), rest: gen.bool() }), 1, 14),
        from: gen.pick([0, 4] as const),
        maxBytes: gen.pick([0, 20 * SIDE * SIDE * 4] as const),
        frameMs: gen.pick([0, 1000] as const),
      }),
      ({ cards, start, steps, from, maxBytes, frameMs }) => {
        const document = memoryDocument<Card>({ elements: cardsAt(cards) });
        const { now, wait } = clocked();
        const tiled = painting(document, start, { from, maxBytes, side: SIDE, frameMs, now, createCanvas: surfaces({ count: 0 }) });
        for (const { change, frames, rest } of steps) {
          if (change.kind === "camera") tiled.engine.setCamera(change.camera);
          else if (change.kind === "all") tiled.engine.invalidate();
          else if (change.kind === "trim") tiled.engine.trimMemory();
          else {
            const id = NAMES[change.index]!;
            const element = document.get(id);
            if (element === undefined) continue;
            if (change.kind === "move") document.set(id, "bounds", { ...element.bounds, ...change.at });
            else if (change.kind === "shadow") document.set(id, "shadow", change.shadow);
            else document.delete(id);
          }
          for (let frame = 0; frame < frames; frame += 1) {
            tiled.engine.paint();
            wait(16);
          }
          if (!rest) continue;
          let left = 400;
          while (tiled.engine.paint().pending === true) {
            wait(16);
            left -= 1;
            expect(left).toBeGreaterThan(0);
          }
          const direct = painting(document, tiled.engine.camera());
          direct.engine.paint();
          expect(tiled.pixels()).toBe(direct.pixels());
          direct.engine.destroy();
        }
        tiled.engine.destroy();
      },
      { runs: 30 },
    );
  }, 30_000);

  const crowd = () => memoryDocument<Card>({ elements: cardsAt(Array.from({ length: NAMES.length }, (_, position) => ({ at: { x: (position % 4) * 12, y: Math.floor(position / 4) * 12 }, shadow: 0 }))) });
  const settle = (box: ReturnType<typeof painting>, wait: (by: number) => void) => {
    while (box.engine.paint().pending === true) wait(16);
  };

  it("paint no element while the camera moves over what is painted", () => {
    const { now, wait } = clocked();
    const box = painting(crowd(), { scale: 1, offset: { x: 0, y: 0 } }, { from: 0, side: SIDE, now, createCanvas: surfaces({ count: 0 }) });
    settle(box, wait);
    box.drawn.length = 0;
    for (let frame = 1; frame <= 10; frame += 1) {
      box.engine.setCamera({ scale: 1, offset: { x: -frame, y: -frame } });
      box.engine.paint();
      wait(16);
    }
    for (let frame = 1; frame <= 10; frame += 1) {
      box.engine.setCamera({ scale: 1 + frame / 10, offset: { x: -10, y: -10 } });
      box.engine.paint();
      wait(16);
    }
    expect(box.drawn).toEqual([]);
    expect(box.pixels()).toMatch(/[A-P]/);
  });

  it("paint only what a change touches", () => {
    const document = crowd();
    const { now, wait } = clocked();
    const box = painting(document, { scale: 1, offset: { x: 0, y: 0 } }, { from: 0, side: SIDE, now, createCanvas: surfaces({ count: 0 }) });
    settle(box, wait);
    box.drawn.length = 0;
    document.set("a", "bounds", { x: 1, y: 0, width: 8, height: 8 });
    box.engine.paint();
    expect(new Set(box.drawn)).toEqual(new Set(["a"]));
  });

  it("keep within their memory while the camera travels", () => {
    const { now, wait } = clocked();
    const made = { count: 0 };
    const live = new Set<HTMLCanvasElement>();
    const make = surfaces(made);
    const box = painting(crowd(), { scale: 1, offset: { x: 0, y: 0 } }, {
      from: 0,
      side: SIDE,
      maxBytes: 40 * SIDE * SIDE * 4,
      now,
      createCanvas: (width, height) => {
        const canvas = make(width, height);
        live.add(canvas);
        return canvas;
      },
    });
    for (let round = 0; round < 40; round += 1) {
      box.engine.setCamera({ scale: 1 + (round % 7) / 3, offset: { x: -round * 2, y: -round } });
      settle(box, wait);
    }
    expect([...live].filter((canvas) => canvas.width > 0).length).toBeLessThanOrEqual(48);
    box.engine.destroy();
    expect([...live].filter((canvas) => canvas.width > 0)).toEqual([]);
  });

  it("give back what is off screen and keep the picture without painting it again", () => {
    const { now, wait } = clocked();
    const live = new Set<HTMLCanvasElement>();
    const make = surfaces({ count: 0 });
    const box = painting(crowd(), { scale: 1, offset: { x: 0, y: 0 } }, {
      from: 0,
      side: SIDE,
      now,
      createCanvas: (width, height) => {
        const canvas = make(width, height);
        live.add(canvas);
        return canvas;
      },
    });
    const held = () => [...live].filter((canvas) => canvas.width > 0).length;
    settle(box, wait);
    const atRest = held();
    for (const scale of [2, 3, 1]) {
      box.engine.setCamera({ scale, offset: { x: -20 * (scale - 1), y: 0 } });
      settle(box, wait);
    }
    const picture = box.pixels();
    expect(held()).toBeGreaterThan(atRest);
    box.engine.trimMemory();
    expect(held()).toBeLessThanOrEqual(atRest);
    box.drawn.length = 0;
    box.engine.setCamera({ scale: 1, offset: { x: 0, y: 0 } });
    settle(box, wait);
    expect(box.pixels()).toBe(picture);
    expect(box.drawn).toEqual([]);
  });
});
