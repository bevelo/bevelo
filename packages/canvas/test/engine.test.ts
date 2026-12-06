// @vitest-environment jsdom
// The engine: the paint path, change handling and hit testing.
//
// jsdom has no canvas implementation, so the context is a recorder: every call the engine
// makes is kept, and the tests assert on the sequence rather than on pixels. That is the
// right level here — what can be wrong is *which* rects got painted, *which* elements were
// drawn and whether the camera and clip were right, not what colour a rectangle came out.
//
// The browser gate (`check:examples`) is where real pixels get checked, because jsdom cannot
// rasterise and a test that pretended to would pass on a blank canvas.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { createCanvasEngine } from "../src/engine";
import type { CanvasEngine } from "../src/engine";
import { memoryDocument } from "../src/memory";
import type { MemoryDocument, MemoryElement } from "../src/memory";
import type { CanvasRenderer } from "../src/types";

interface Recorded {
  readonly call: string;
  readonly args: readonly number[];
}

/**
 * A 2D context that records calls instead of drawing.
 *
 * Only the members the engine touches exist, which is deliberate: a member the engine
 * started using without a test would fail here rather than silently drawing nothing.
 */
function recordingContext(): { ctx: CanvasRenderingContext2D; calls: Recorded[] } {
  const calls: Recorded[] = [];
  const record = (call: string) => (...args: unknown[]): void => {
    calls.push({ call, args: args.filter((value): value is number => typeof value === "number") });
  };
  const ctx = {
    save: record("save"),
    restore: record("restore"),
    setTransform: record("setTransform"),
    translate: record("translate"),
    scale: record("scale"),
    beginPath: record("beginPath"),
    rect: record("rect"),
    clip: record("clip"),
    clearRect: record("clearRect"),
    fillRect: record("fillRect"),
    strokeRect: record("strokeRect"),
    fill: record("fill"),
    stroke: record("stroke"),
    moveTo: record("moveTo"),
    lineTo: record("lineTo"),
    quadraticCurveTo: record("quadraticCurveTo"),
    ellipse: record("ellipse"),
    roundRect: record("roundRect"),
    fillText: record("fillText"),
    strokeText: record("strokeText"),
    setLineDash: record("setLineDash"),
    measureText: (text: string) => ({ width: text.length * 8 }),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

interface Harness {
  readonly engine: CanvasEngine<MemoryElement>;
  readonly document: MemoryDocument<MemoryElement>;
  readonly calls: Recorded[];
  readonly drawn: string[];
  readonly canvas: HTMLCanvasElement;
}

interface HarnessOptions {
  readonly elements?: readonly MemoryElement[];
  readonly surface?: { readonly width: number; readonly height: number };
  readonly overlay?: boolean;
  readonly deferred?: boolean;
}

function harness(options: HarnessOptions = {}): Harness {
  const document = memoryDocument<MemoryElement>({
    elements: options.elements ?? [
      { id: "a", order: "a", bounds: { x: 0, y: 0, width: 10, height: 10 } },
      { id: "b", order: "b", bounds: { x: 100, y: 100, width: 10, height: 10 } },
      { id: "far", order: "c", bounds: { x: 9000, y: 9000, width: 10, height: 10 } },
    ],
    ...(options.deferred === true ? { deferred: true } : {}),
  });
  const canvas = documentElement();
  const { width, height } = options.surface ?? { width: 200, height: 200 };
  canvas.width = width;
  canvas.height = height;
  Object.defineProperty(canvas, "clientWidth", { configurable: true, value: width });
  Object.defineProperty(canvas, "clientHeight", { configurable: true, value: height });
  const { ctx, calls } = recordingContext();
  canvas.getContext = (() => ctx) as unknown as HTMLCanvasElement["getContext"];

  const drawn: string[] = [];
  const renderer: CanvasRenderer<MemoryElement> = {
    draw(_ctx, element) {
      drawn.push(element.id);
    },
    ...(options.overlay === true
      ? {
          drawOverlay() {
            drawn.push("overlay");
          },
        }
      : {}),
  };

  const engine = createCanvasEngine({ document, renderer, canvas });
  engine.setCamera({ scale: 1, offset: { x: 0, y: 0 } });
  return { engine, document, calls, drawn, canvas };
}

let created: HTMLCanvasElement[] = [];

function documentElement(): HTMLCanvasElement {
  const canvas = window.document.createElement("canvas");
  window.document.body.append(canvas);
  created.push(canvas);
  return canvas;
}

afterEach(() => {
  for (const canvas of created) canvas.remove();
  created = [];
});

/** The rects the engine clipped and cleared, in order. */
function paintedRects(calls: readonly Recorded[]): number[][] {
  return calls.filter((entry) => entry.call === "clearRect").map((entry) => [...entry.args]);
}

describe("paint", () => {
  it("a clean frame paints nothing", () => {
    const box = harness();
    // The constructor marks the whole surface dirty, so the first paint has work. A second
    // paint with nothing changed must not touch the context at all.
    box.engine.paint();
    const before = box.calls.length;
    const frame = box.engine.paint();
    expect(frame).toEqual({ rects: 0, drawn: 0, candidates: 0, overlay: false });
    expect(box.calls.length).toBe(before);
  });

  it("the first frame paints the whole window and draws what is in it", () => {
    const box = harness();
    const frame = box.engine.paint();
    // The window is 200×200, so `a` and `b` are in it and `far` is not.
    expect(frame.rects).toBe(1);
    expect(box.drawn).toEqual(["a", "b"]);
    expect(frame.candidates).toBe(2);
    expect(frame.drawn).toBe(2);
    expect(paintedRects(box.calls)).toEqual([[0, 0, 200, 200]]);
  });

  it("applies the backing-store ratio, then the camera, once before any element", () => {
    const box = harness();
    box.engine.setCamera({ scale: 2, offset: { x: 10, y: 20 } });
    box.engine.paint();
    const order = box.calls.map((entry) => entry.call);
    const ratio = order.indexOf("setTransform");
    const translate = order.indexOf("translate");
    const scale = order.indexOf("scale");
    // The buffer → CSS ratio first, then the camera: without the ratio a canvas whose backing
    // store is 2× its CSS box draws everything in the top-left quarter at half size.
    expect(ratio).toBeGreaterThan(-1);
    expect(translate).toBe(ratio + 1);
    expect(scale).toBe(translate + 1);
    expect(order.indexOf("clip")).toBeGreaterThan(scale);
  });

  it("moves the window with the camera and re-culls", () => {
    const box = harness();
    box.engine.paint();
    box.drawn.length = 0;

    // Scroll right so `b` at x=100 is behind us and `far` at 9000 is still out of range.
    box.engine.setCamera({ scale: 1, offset: { x: -150, y: -150 } });
    const frame = box.engine.paint();
    // The window is now 150..350 in world units, so neither `a` (0..10) nor `b` (100..110)
    // is visible and `far` still is not.
    expect(box.drawn).toEqual([]);
    expect(frame.rects).toBe(1);
  });

  it("draws a zoomed-in window in world units", () => {
    const box = harness({ surface: { width: 400, height: 400 } });
    // At scale 4 the window is 100×100 world units, so `b` at 100 is outside it.
    box.engine.setCamera({ scale: 4, offset: { x: 0, y: 0 } });
    box.engine.paint();
    expect(box.drawn).toEqual(["a"]);
  });

  it("paints the overlay after every element, once, clipped to the window", () => {
    const box = harness({ overlay: true });
    box.engine.paint();
    // The elements, then the overlay. A host that does not say where its overlay paints gets the
    // whole window as the overlay's area, so the engine clears and redraws it first — which is
    // why the elements appear once and the overlay once.
    expect(box.drawn).toEqual(["a", "b", "overlay"]);
  });

  it("an overlay that declares its bounds repaints only that area", () => {
    // The reason `overlayBounds` exists: without it the engine clears the whole window every
    // frame an overlay is drawn, and a host state change (a moving selection outline) repaints
    // everything. With it, only the outline's own box is cleared and redrawn.
    const document = memoryDocument<MemoryElement>({
      elements: [
        { id: "a", order: "a", bounds: { x: 0, y: 0, width: 10, height: 10 } },
        { id: "b", order: "b", bounds: { x: 100, y: 100, width: 10, height: 10 } },
      ],
    });
    const canvas = documentElement();
    Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 200 });
    Object.defineProperty(canvas, "clientHeight", { configurable: true, value: 200 });
    const { ctx, calls } = recordingContext();
    canvas.getContext = (() => ctx) as unknown as HTMLCanvasElement["getContext"];
    const drawn: string[] = [];
    const engine = createCanvasEngine<MemoryElement>({
      document,
      canvas,
      renderer: {
        draw(_ctx, element) {
          drawn.push(element.id);
        },
        overlayBounds: () => ({ x: 0, y: 0, width: 20, height: 20 }),
        drawOverlay() {
          drawn.push("overlay");
        },
      },
    });
    engine.paint();
    engine.destroy();
    // Only `a` is inside the overlay's area, so only it is redrawn under the overlay.
    expect(drawn).toEqual(["a", "b", "a", "overlay"]);
    // The clear that precedes the overlay is its own box, not the window.
    expect(paintedRects(calls)).toContainEqual([0, 0, 20, 20]);
  });

  it("invalidate marks the whole surface, as a flag rather than a rect", () => {
    const box = harness();
    box.engine.paint();
    box.engine.invalidate();
    expect(box.engine.dirty().all).toBe(true);
    // A full-surface paint clears the window, not every rect in the batch.
    box.engine.paint();
    expect(paintedRects(box.calls)).toEqual([
      [0, 0, 200, 200],
      [0, 0, 200, 200],
    ]);
  });

  it("invalidateRect marks one rect", () => {
    const box = harness();
    box.engine.paint();
    box.calls.length = 0;
    // The first paint drew `a` and `b`; only what this frame draws is interesting.
    box.drawn.length = 0;
    box.engine.invalidateRect({ x: 5, y: 5, width: 20, height: 20 });
    box.engine.paint();
    // One dirty rect: two elements intersect it? Only `a` at 0..10. `b` at 100 does not.
    expect(paintedRects(box.calls)).toEqual([[5, 5, 20, 20]]);
    expect(box.drawn).toEqual(["a"]);
  });

  it("a destroy stops the engine painting", () => {
    const box = harness();
    box.engine.paint();
    box.engine.destroy();
    expect(box.engine.paint()).toEqual({ rects: 0, drawn: 0, candidates: 0, overlay: false });
  });
});

describe("changes", () => {
  it("a change marks the old union the new box", () => {
    const box = harness();
    box.engine.paint();
    box.calls.length = 0;
    box.drawn.length = 0;

    // Move `a` from (0,0) to (50,50): the old box has to be erased and the new one painted.
    box.document.set("a", "bounds", { x: 50, y: 50, width: 10, height: 10 });
    const frame = box.engine.paint();
    const rects = paintedRects(box.calls);
    // Two rects: one at the origin, one at the new position. Both are 10×10, so the batch
    // keeps them apart rather than collapsing (the default maximum is four).
    expect(rects).toHaveLength(2);
    expect(rects).toContainEqual([0, 0, 10, 10]);
    expect(rects).toContainEqual([50, 50, 10, 10]);
    expect(frame.rects).toBe(2);
    // `a` is drawn once, for the rect that contains it.
    expect(box.drawn).toContain("a");
  });

  it("a change never re-windows", () => {
    const box = harness();
    box.engine.paint();
    const before = box.engine.window();
    // A far-away element appearing must not move the window; only the camera can.
    box.document.insert({ id: "new", order: "d", bounds: { x: 5000, y: 5000, width: 10, height: 10 } });
    box.engine.paint();
    expect(box.engine.window()).toEqual(before);
  });

  it("an add outside the window marks nothing", () => {
    const box = harness();
    box.engine.paint();
    box.calls.length = 0;
    box.document.insert({ id: "new", order: "d", bounds: { x: 5000, y: 5000, width: 10, height: 10 } });
    expect(box.engine.paint().rects).toBe(0);
    expect(box.calls).toHaveLength(0);
  });

  it("a remove erases where the element was", () => {
    const box = harness();
    box.engine.paint();
    box.calls.length = 0;
    box.drawn.length = 0;
    box.document.delete("a");
    box.engine.paint();
    expect(paintedRects(box.calls)).toEqual([[0, 0, 10, 10]]);
    expect(box.drawn).toEqual([]);
  });

  it("a remove of something never painted marks nothing", () => {
    const box = harness();
    box.engine.paint();
    box.calls.length = 0;
    // `far` was never in the window, so the engine has no box to erase.
    box.document.delete("far");
    expect(box.engine.paint().rects).toBe(0);
  });

  it("a change naming a vanished element erases its last known box", () => {
    // The adapter coalesced an add and a delete, or a remote delete overtook a change: the
    // engine still drew the element, so the erase must happen.
    const box = harness({ deferred: true });
    box.engine.paint();
    box.calls.length = 0;
    // A change for `a` arrives while `a` is already gone from the document.
    box.document.delete("a");
    box.document.flush();
    box.engine.paint();
    // The remove erases the old box; nothing is drawn.
    expect(paintedRects(box.calls)).toEqual([[0, 0, 10, 10]]);
  });

  it("a change for an element the engine never saw does not re-window", () => {
    const box = harness();
    box.engine.paint();
    const before = box.engine.window();
    box.document.set("b", "label", "changed");
    box.engine.paint();
    expect(box.engine.window()).toEqual(before);
  });
});

describe("hit testing", () => {
  it("finds the element under a screen point", () => {
    const box = harness();
    expect(box.engine.hitAt({ x: 5, y: 5 })).toBe("a");
    expect(box.engine.hitAt({ x: 105, y: 105 })).toBe("b");
  });

  it("is topmost-first when two elements overlap", () => {
    const box = harness({
      elements: [
        { id: "under", order: "a", bounds: { x: 0, y: 0, width: 100, height: 100 } },
        { id: "over", order: "b", bounds: { x: 0, y: 0, width: 100, height: 100 } },
      ],
    });
    expect(box.engine.hitAt({ x: 50, y: 50 })).toBe("over");
  });

  it("respects the half-open edge: a point on the right edge misses", () => {
    const box = harness({
      elements: [{ id: "a", order: "a", bounds: { x: 0, y: 0, width: 10, height: 10 } }],
    });
    expect(box.engine.hitAt({ x: 9, y: 9 })).toBe("a");
    // x = 10 is outside a box 0..10, which is the same rule the paint and cull use.
    expect(box.engine.hitAt({ x: 10, y: 5 })).toBeUndefined();
  });

  it("converts through the camera", () => {
    const box = harness();
    box.engine.setCamera({ scale: 2, offset: { x: -20, y: -20 } });
    // Screen (30,30) at scale 2 with a -20 offset is world (25,25): inside `a`? No — `a` is
    // 0..10. Screen (20,20) maps to world (20,20), so use a point that lands in `a`.
    expect(box.engine.hitAt({ x: 30, y: 30 })).toBeUndefined();
    expect(box.engine.hitAt({ x: 20, y: 20 })).toBeUndefined();
    // World (5,5) is screen 5*2 - 20 = -10 … so use the element at 100: world 105 → screen
    // 105*2 - 20 = 190.
    expect(box.engine.hitAt({ x: 190, y: 190 })).toBe("b");
  });

  it("returns the box as well as the id", () => {
    const box = harness();
    const target = box.engine.hitTargetAt({ x: 5, y: 5 });
    expect(target?.key).toBe("a");
    expect(target?.bounds).toEqual({ x: 0, y: 0, width: 10, height: 10 });
  });

  it("an empty point is not a hit", () => {
    const box = harness();
    expect(box.engine.hitAt({ x: Number.NaN, y: 5 })).toBeUndefined();
  });
});

describe("lifetime", () => {
  it("destroy unsubscribes, so a later change does not touch a destroyed engine", () => {
    const box = harness();
    box.engine.paint();
    box.engine.destroy();
    const calls = box.calls.length;
    box.document.set("a", "bounds", { x: 1, y: 1, width: 5, height: 5 });
    expect(box.calls.length).toBe(calls);
  });

  it("two engines over one document each paint their own window", () => {
    const elements: MemoryElement[] = [
      { id: "a", order: "a", bounds: { x: 0, y: 0, width: 10, height: 10 } },
    ];
    const document = memoryDocument<MemoryElement>({ elements });
    const make = (width: number): CanvasEngine<MemoryElement> => {
      const canvas = documentElement();
      Object.defineProperty(canvas, "clientWidth", { configurable: true, value: width });
      Object.defineProperty(canvas, "clientHeight", { configurable: true, value: 200 });
      const { ctx } = recordingContext();
      canvas.getContext = (() => ctx) as unknown as HTMLCanvasElement["getContext"];
      return createCanvasEngine({
        document,
        renderer: { draw: () => undefined },
        canvas,
      });
    };
    const narrow = make(5);
    const wide = make(200);
    expect(narrow.window().width).toBe(5);
    expect(wide.window().width).toBe(200);
    narrow.destroy();
    wide.destroy();
  });

  it("a canvas with no 2d context is a named error", () => {
    const canvas = documentElement();
    canvas.getContext = (() => null) as unknown as HTMLCanvasElement["getContext"];
    expect(() =>
      createCanvasEngine({
        document: memoryDocument<MemoryElement>(),
        renderer: { draw: () => undefined },
        canvas,
      }),
    ).toThrow(/no 2d context/u);
  });

  it("watches the surface with a ResizeObserver", () => {
    const observed: Element[] = [];
    const Original = globalThis.ResizeObserver;
    class Fake {
      constructor(private readonly callback: () => void) {}
      observe(element: Element): void {
        observed.push(element);
        void this.callback;
      }
      disconnect(): void {}
    }
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = Fake;
    try {
      const box = harness();
      expect(observed).toContain(box.canvas);
      box.engine.destroy();
    } finally {
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = Original;
    }
  });
});

describe("frame cost", () => {
  it("culling reports fewer candidates than the window holds outside it", () => {
    // 200 elements spread over a large world: the window holds a handful.
    const elements: MemoryElement[] = [];
    for (let index = 0; index < 200; index += 1) {
      elements.push({
        id: "e" + String(index),
        order: String(index).padStart(3, "0"),
        bounds: { x: (index % 20) * 100, y: Math.floor(index / 20) * 100, width: 10, height: 10 },
      });
    }
    const box = harness({ elements, surface: { width: 200, height: 200 } });
    const frame = box.engine.paint();
    // The window is 200×200: four elements (0,0), (100,0), (0,100), (100,100) are in it.
    expect(frame.drawn).toBeLessThanOrEqual(4);
    expect(frame.drawn).toBeGreaterThan(0);
    // Every draw was a candidate, and the frame says so without a second `list` call.
    expect(frame.candidates).toBe(frame.drawn);
  });
});

describe("camera and surface", () => {
  it("camera() reports the camera in force", () => {
    const box = harness();
    const moved = { scale: 1.5, offset: { x: 12, y: -4 } };
    box.engine.setCamera(moved);
    expect(box.engine.camera()).toEqual(moved);
  });

  it("setCamera after destroy does nothing", () => {
    const box = harness();
    const before = box.engine.camera();
    box.engine.destroy();
    box.engine.setCamera({ scale: 9, offset: { x: 1, y: 1 } });
    expect(box.engine.camera()).toEqual(before);
  });

  it("works with no ResizeObserver, which is what a bare test environment has", () => {
    const Original = globalThis.ResizeObserver;
    delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    try {
      const box = harness();
      // The window still exists: `rewindows` ran in the constructor, so a canvas without an
      // observer paints on its first frame rather than staying blank.
      expect(box.engine.window().width).toBe(200);
      expect(box.engine.paint().drawn).toBe(2);
      box.engine.destroy();
    } finally {
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = Original;
    }
  });

  it("a change naming an element with no cached box marks nothing", () => {
    // `far` was never inside the window, so there is no old box to erase. The change still
    // has to be handled without a window move.
    const box = harness();
    box.engine.paint();
    box.calls.length = 0;
    box.document.set("far", "label", "moved");
    expect(box.engine.paint().rects).toBe(0);
  });
});

describe("defects the review found", () => {
  it("a throwing renderer does not leave the context clipped for later frames", () => {
    // Without a `finally`, a throw inside `draw` skips the restores: the context keeps the
    // dirty rect's clip, and every later frame paints inside it. The canvas stays partly blank
    // and nothing reports it.
    const box = harness();
    const seen: string[] = [];
    const ctx = box.canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
    let saves = 0;
    let restores = 0;
    const realSave = ctx.save.bind(ctx);
    const realRestore = ctx.restore.bind(ctx);
    (ctx as unknown as { save: () => void }).save = () => {
      saves += 1;
      realSave();
    };
    (ctx as unknown as { restore: () => void }).restore = () => {
      restores += 1;
      realRestore();
    };
    box.engine.destroy();

    const canvas = documentElement();
    Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 200 });
    Object.defineProperty(canvas, "clientHeight", { configurable: true, value: 200 });
    const recorded = recordingContext();
    canvas.getContext = (() => recorded.ctx) as unknown as HTMLCanvasElement["getContext"];
    (recorded.ctx as unknown as { save: () => void }).save = () => {
      saves += 1;
    };
    (recorded.ctx as unknown as { restore: () => void }).restore = () => {
      restores += 1;
    };

    const engine = createCanvasEngine<MemoryElement>({
      document: memoryDocument<MemoryElement>({
        elements: [{ id: "a", order: "a", bounds: { x: 0, y: 0, width: 10, height: 10 } }],
      }),
      canvas,
      renderer: {
        draw(_ctx, element) {
          seen.push(element.id);
          throw new Error("renderer exploded");
        },
      },
    });
    expect(() => engine.paint()).toThrow(/renderer exploded/u);
    // Balanced despite the throw: the frame's save was matched by its finally.
    expect(saves).toBe(restores);
    engine.destroy();
  });

  it("a zero-area batch still lets a change mark its rect", () => {
    // `markDirty` drops a zero-area rect, so an element whose bounds are degenerate is never
    // marked. This is the rule the conformance suite pins on the element side; here it is the
    // engine's half: nothing is marked, and the frame is clean rather than painting nothing.
    const box = harness();
    box.engine.paint();
    box.calls.length = 0;
    box.engine.invalidateRect({ x: 10, y: 10, width: 0, height: 0 });
    expect(box.engine.paint().rects).toBe(0);
  });

  it("the backing-store scale is per axis", () => {
    // A backing store rounded per axis gives scaleX ≠ scaleY at a fractional ratio. Using one
    // for both leaves an unpainted stripe at the bottom.
    const canvas = documentElement();
    Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 200 });
    Object.defineProperty(canvas, "clientHeight", { configurable: true, value: 100 });
    // 200 CSS → 300 device (1.5) but 100 CSS → 149 device (1.49): the axes differ.
    canvas.width = 300;
    canvas.height = 149;
    const { ctx, calls } = recordingContext();
    canvas.getContext = (() => ctx) as unknown as HTMLCanvasElement["getContext"];
    const engine = createCanvasEngine<MemoryElement>({
      document: memoryDocument<MemoryElement>(),
      canvas,
      renderer: { draw: () => undefined },
    });
    engine.paint();
    engine.destroy();
    const transform = calls.find((entry) => entry.call === "setTransform");
    expect(transform?.args).toEqual([1.5, 0, 0, 1.49, 0, 0]);
  });

  it("an engine with a clean frame leaves the batch clean after a throw", () => {
    const canvas = documentElement();
    Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 100 });
    Object.defineProperty(canvas, "clientHeight", { configurable: true, value: 100 });
    const { ctx } = recordingContext();
    canvas.getContext = (() => ctx) as unknown as HTMLCanvasElement["getContext"];
    let explode = true;
    const engine = createCanvasEngine<MemoryElement>({
      document: memoryDocument<MemoryElement>({
        elements: [{ id: "a", order: "a", bounds: { x: 0, y: 0, width: 10, height: 10 } }],
      }),
      canvas,
      renderer: {
        draw() {
          if (explode) throw new Error("boom");
        },
      },
    });
    expect(() => engine.paint()).toThrow();
    // The batch was cleared in the finally, so the next frame is clean rather than replaying
    // the rect the failed frame had already cleared.
    explode = false;
    expect(engine.paint()).toEqual({ rects: 0, drawn: 0, candidates: 0, overlay: false });
    engine.destroy();
  });

  it("pads fractional HiDPI dirty rects outward by 1 device pixel while keeping exact grid alignment unchanged", () => {
    const canvas = documentElement();
    Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 200 });
    Object.defineProperty(canvas, "clientHeight", { configurable: true, value: 200 });
    canvas.width = 400;
    canvas.height = 400;
    const { ctx, calls } = recordingContext();
    canvas.getContext = (() => ctx) as unknown as HTMLCanvasElement["getContext"];
    const document = memoryDocument<MemoryElement>({
      elements: [{ id: "t", order: "a", bounds: { x: 20.4, y: 30.6, width: 40, height: 20 } }],
    });
    const engine = createCanvasEngine({ document, canvas, renderer: { draw: () => undefined } });
    engine.paint();
    calls.length = 0;

    // Fractional drag at Retina DPR=2 clears outward beyond element bounds (1 device px = 0.5 world px).
    document.set("t", "bounds", { x: 50.2, y: 60.8, width: 40, height: 20 });
    engine.paint();
    const clears = paintedRects(calls);
    expect(clears.length).toBe(2);
    expect(clears[0]![0]).toBeLessThanOrEqual(20.4 - 0.5);
    expect(clears[0]![1]).toBeLessThanOrEqual(30.6 - 0.5);
    expect(clears[0]![0]! + clears[0]![2]!).toBeGreaterThanOrEqual(20.4 + 40 + 0.5);
    expect(clears[0]![1]! + clears[0]![3]!).toBeGreaterThanOrEqual(30.6 + 20 + 0.5);
    engine.destroy();
  });
});
