// @vitest-environment jsdom
// Elements that paint past their bounds: a partial repaint must leave the same picture as a whole one.

import { describe, expect, it } from "vite-plus/test";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { createCanvasEngine } from "../src/engine";
import { memoryDocument } from "../src/memory";
import type { Camera } from "../src/types";
import { pixelCanvas, SIZE } from "./support/pixel-canvas";
import type { Card } from "./support/pixel-canvas";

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
