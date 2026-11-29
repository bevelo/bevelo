// The presence layer: other people's cursors, selections and gesture previews.
//
// The contract that matters most is the claim. The engine clears and repaints exactly what the
// overlay claims, so any pixel the layer paints outside it is a trail that never goes away. jsdom has
// no rasteriser, so the claim is checked against a context that tracks geometry: every point a path
// or a rect reaches, through the layer's own translate and scale, widened by half the stroke width
// when it is stroked. The painted extent must sit inside the claim at every scale.

import { describe, expect, it } from "vite-plus/test";
import type { Rect } from "@ui-kit/core";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { createDraftDocument } from "../src/draft";
import {
  createPresenceLayer,
  livePeers,
  pendingEntries,
  pendingToRecord,
  previewElement,
  withPresence,
  PRESENCE_EXPIRE_MS,
  TAG_MAX_WIDTH_PX,
} from "../src/presence";
import type { PresencePeer } from "../src/presence";
import type { CanvasCamera, CanvasRenderer } from "../src/types";
import { withField } from "../src/fields";
import { box, fakeCanvas, paintedRects } from "./support/recorder";
import { createCanvasEngine } from "../src/engine";

/** A 2D context that records the world extent of everything painted, through translate and scale. */
function extentContext(): { ctx: CanvasRenderingContext2D; painted: Rect[]; texts: string[] } {
  const painted: Rect[] = [];
  const texts: string[] = [];
  type M = { a: number; d: number; e: number; f: number };
  let m: M = { a: 1, d: 1, e: 0, f: 0 };
  const stack: M[] = [];
  let path: Array<{ x: number; y: number }> = [];
  const state = { lineWidth: 1, font: "10px sans-serif" };
  const map = (x: number, y: number): { x: number; y: number } => ({ x: m.a * x + m.e, y: m.d * y + m.f });
  const pushBox = (x0: number, y0: number, x1: number, y1: number, grow: number): void => {
    const p = map(Math.min(x0, x1) - grow, Math.min(y0, y1) - grow);
    const q = map(Math.max(x0, x1) + grow, Math.max(y0, y1) + grow);
    painted.push({ x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(q.x - p.x), height: Math.abs(q.y - p.y) });
  };
  const flushPath = (grow: number): void => {
    if (path.length === 0) return;
    const xs = path.map((point) => point.x);
    const ys = path.map((point) => point.y);
    // The path is stored in local units, so widening happens before the transform, like a stroke does.
    pushBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), grow);
  };
  const ctx = {
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(value: number) {
      state.lineWidth = value;
    },
    get font() {
      return state.font;
    },
    set font(value: string) {
      state.font = value;
    },
    strokeStyle: "",
    fillStyle: "",
    globalAlpha: 1,
    lineJoin: "miter",
    textBaseline: "alphabetic",
    textAlign: "start",
    save: () => stack.push({ ...m }),
    restore: () => {
      m = stack.pop() ?? m;
    },
    translate: (x: number, y: number) => {
      m = { ...m, e: m.e + m.a * x, f: m.f + m.d * y };
    },
    scale: (x: number, y: number) => {
      m = { ...m, a: m.a * x, d: m.d * y };
    },
    setLineDash: () => {},
    beginPath: () => {
      path = [];
    },
    closePath: () => {},
    moveTo: (x: number, y: number) => path.push({ x, y }),
    lineTo: (x: number, y: number) => path.push({ x, y }),
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => path.push({ x: cx, y: cy }, { x, y }),
    fill: () => flushPath(0),
    stroke: () => flushPath(state.lineWidth / 2),
    fillRect: (x: number, y: number, w: number, h: number) => pushBox(x, y, x + w, y + h, 0),
    strokeRect: (x: number, y: number, w: number, h: number) => pushBox(x, y, x + w, y + h, state.lineWidth / 2),
    fillText: (text: string, x: number, y: number, maxWidth?: number) => {
      texts.push(text);
      const size = Number(/(\d+(?:\.\d+)?)px/.exec(state.font)?.[1] ?? 10);
      // Middle baseline: glyphs reach about 0.7em either side of y. maxWidth bounds the advance.
      pushBox(x, y - size * 0.7, x + (maxWidth ?? Infinity), y + size * 0.7, 0);
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, painted, texts };
}

function contains(outer: Rect, inner: Rect, epsilon = 1e-9): boolean {
  return (
    inner.x >= outer.x - epsilon &&
    inner.y >= outer.y - epsilon &&
    inner.x + inner.width <= outer.x + outer.width + epsilon &&
    inner.y + inner.height <= outer.y + outer.height + epsilon
  );
}

const ELEMENTS: MemoryElement[] = [
  { id: "a", order: "1", bounds: box(100, 100, 80, 60) },
  { id: "b", order: "2", bounds: box(300, 200, 50, 50) },
];

function peer(over: Partial<PresencePeer> = {}): PresencePeer {
  return { id: "p1", name: "Ada", colour: "#e5484d", seen: 1000, ...over };
}

function setup(peers: readonly PresencePeer[], scale = 1, now = 1000) {
  const document = memoryDocument<MemoryElement>({ elements: ELEMENTS });
  const clock = { now, peers, camera: { scale, offset: { x: 0, y: 0 } } as CanvasCamera };
  const layer = createPresenceLayer<MemoryElement>({
    peers: () => clock.peers,
    document: () => document,
    camera: () => clock.camera,
    now: () => clock.now,
  });
  return { document, clock, layer };
}

describe("canvas: presence claim covers what it paints", () => {
  const everything = peer({
    name: "A rather long collaborator name that hits the tag limit",
    cursor: { x: 40, y: 60 },
    selection: ["a", "b", "gone"],
    pending: new Map([["b", new Map<string, unknown>([["x", 340], ["width", 90]])]]),
  });
  const second = peer({ id: "p2", name: "Bo", colour: "#2f80ed", cursor: { x: 500, y: 10 }, selection: ["b"] });

  for (const scale of [0.1, 0.5, 1, 2, 8]) {
    it(`every painted pixel is inside the claim at scale ${scale}`, () => {
      const { clock, layer } = setup([everything, second], scale);
      const { ctx, painted, texts } = extentContext();
      const claim = layer.claim();
      layer.draw(ctx, clock.camera);
      expect(painted.length).toBeGreaterThan(0);
      expect(texts).toEqual([everything.name, "Bo"]);
      for (const rect of painted) expect(contains(claim, rect), JSON.stringify({ rect, claim })).toBe(true);
    });
  }

  it("the cursor is a constant size on screen: its world reach shrinks as the scale grows", () => {
    const only = peer({ cursor: { x: 0, y: 0 } });
    const at1 = setup([only], 1).layer.area();
    const at4 = setup([only], 4).layer.area();
    expect(at4.width).toBeCloseTo(at1.width / 4, 9);
    expect(at4.height).toBeCloseTo(at1.height / 4, 9);
    // The tag sits below and to the right of the tip, so the claim runs that way from the point.
    expect(at1.x).toBeLessThan(0);
    expect(at1.x + at1.width).toBeGreaterThan(10);
    expect(at1.y + at1.height).toBeGreaterThanOrEqual(38);
  });

  it("a long name is capped at the tag limit and squeezed into it", () => {
    const { clock, layer } = setup([peer({ name: "x".repeat(400), cursor: { x: 0, y: 0 } })]);
    const claim = layer.area();
    expect(claim.x + claim.width).toBeLessThanOrEqual(10 + TAG_MAX_WIDTH_PX + 1e-9);
    const { ctx, painted } = extentContext();
    layer.draw(ctx, clock.camera);
    for (const rect of painted) expect(contains(claim, rect)).toBe(true);
  });

  it("nothing live paints nothing and claims a zero-size area", () => {
    const { clock, layer } = setup([]);
    const { ctx, painted } = extentContext();
    expect(layer.claim()).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    layer.draw(ctx, clock.camera);
    expect(painted).toEqual([]);
  });
});

describe("canvas: presence peers come and go", () => {
  it("a peer last seen longer ago than the expiry is neither painted nor claimed", () => {
    const { clock, layer } = setup([peer({ cursor: { x: 0, y: 0 }, seen: 1000 })], 1, 1000);
    expect(layer.live()).toHaveLength(1);
    expect(layer.area().width).toBeGreaterThan(0);
    clock.now = 1000 + PRESENCE_EXPIRE_MS;
    expect(layer.live()).toHaveLength(1);
    clock.now = 1000 + PRESENCE_EXPIRE_MS + 1;
    expect(layer.live()).toHaveLength(0);
    expect(layer.area().width).toBe(0);
    const { ctx, painted } = extentContext();
    layer.draw(ctx, clock.camera);
    expect(painted).toEqual([]);
  });

  it("nextExpiry is the soonest live peer's expiry, and undefined with none live", () => {
    const { clock, layer } = setup([peer({ seen: 900 }), peer({ id: "p2", seen: 950 })], 1, 1000);
    expect(layer.nextExpiry()).toBe(900 + PRESENCE_EXPIRE_MS);
    clock.now = 900 + PRESENCE_EXPIRE_MS + 1;
    expect(layer.nextExpiry()).toBe(950 + PRESENCE_EXPIRE_MS);
    clock.now = 1e9;
    expect(layer.nextExpiry()).toBeUndefined();
  });

  it("livePeers keeps one entry per id, the most recently seen", () => {
    const old = peer({ seen: 10, name: "old" });
    const fresh = peer({ seen: 20, name: "fresh" });
    expect(livePeers([old, fresh], 20).map((entry) => entry.name)).toEqual(["fresh"]);
    expect(livePeers([fresh, old], 20).map((entry) => entry.name)).toEqual(["fresh"]);
  });

  it("dirtyArea covers the last claim after a peer leaves, so the next paint erases it", () => {
    const { clock, layer } = setup([peer({ cursor: { x: 50, y: 50 } })]);
    const before = layer.claim();
    clock.peers = [];
    expect(layer.dirtyArea()).toEqual(before);
    clock.peers = [peer({ cursor: { x: 400, y: 400 } })];
    const dirty = layer.dirtyArea();
    expect(contains(dirty, before)).toBe(true);
    expect(contains(dirty, layer.area())).toBe(true);
  });
});

describe("canvas: a peer's pending fields preview like the draft's", () => {
  it("previewElement applies geometry fields to one component of bounds, exactly as withField does", () => {
    const element = ELEMENTS[0]!;
    const fields: Array<readonly [string, unknown]> = [["x", 120], ["height", 90], ["hue", 30]];
    const expected = withField(withField(withField(element, "x", 120), "height", 90), "hue", 30);
    expect(previewElement(element, fields)).toEqual(expected);
    expect(previewElement(element, fields).bounds).toEqual(box(120, 100, 80, 90));
  });

  it("the preview of a draft's own pending map is the draft's own view of the element", () => {
    const base = memoryDocument<MemoryElement>({ elements: ELEMENTS });
    let reported: ReadonlyMap<string, ReadonlyMap<string, unknown>> = new Map();
    const draft = createDraftDocument({ document: base, onPending: (pending) => (reported = new Map([...pending].map(([id, f]) => [id, new Map(f)]))) });
    draft.begin();
    draft.document.set("a", "x", 140);
    draft.document.set("a", "y", 130);
    draft.document.set("b", "width", 70);
    for (const [id, fields] of pendingEntries(reported)) {
      expect(previewElement(base.get(id)!, fields)).toEqual(draft.document.get(id));
    }
    // And the record a channel would carry previews the same.
    for (const [id, fields] of pendingEntries(pendingToRecord(reported))) {
      expect(previewElement(base.get(id)!, fields)).toEqual(draft.document.get(id));
    }
    draft.destroy();
  });

  it("a ghost is drawn at the previewed box, and not for a preview that lands where the element is", () => {
    const moved = peer({ pending: { a: { x: 150, y: 120 } } });
    const { clock, layer } = setup([moved]);
    const { ctx, painted } = extentContext();
    layer.draw(ctx, clock.camera);
    // fillRect at the ghost box exactly, then its stroke one pixel wider.
    expect(painted[0]).toEqual(box(150, 120, 80, 60));
    const still = setup([peer({ pending: { a: { x: 100 } } })]);
    expect(still.layer.area().width).toBe(0);
  });

  it("pending fields for an element this replica does not have are skipped", () => {
    const { layer } = setup([peer({ pending: { nowhere: { x: 1 } }, selection: ["nowhere"] })]);
    expect(layer.area().width).toBe(0);
  });
});

describe("canvas: withPresence through the engine", () => {
  it("removing a peer repaints where its cursor was", () => {
    const document = memoryDocument<MemoryElement>({ elements: ELEMENTS });
    const state: { peers: readonly PresencePeer[] } = { peers: [peer({ cursor: { x: 20, y: 20 } })] };
    let camera: CanvasCamera = { scale: 1, offset: { x: 0, y: 0 } };
    const layer = createPresenceLayer<MemoryElement>({ peers: () => state.peers, document: () => document, camera: () => camera, now: () => 1000 });
    const host: CanvasRenderer<MemoryElement> = { draw() {} };
    const { canvas, calls } = fakeCanvas({ width: 200, height: 200 });
    const engine = createCanvasEngine({ document, renderer: withPresence(host, layer), canvas });
    camera = engine.camera();
    engine.paint();
    const shown = layer.area();
    calls.length = 0;
    state.peers = [];
    engine.invalidateRect(layer.dirtyArea());
    engine.paint();
    const cleared = paintedRects(calls);
    expect(cleared.some(([x, y, w, h]) => contains({ x: x!, y: y!, width: w!, height: h! }, shown))).toBe(true);
  });

  it("a host overlay without overlayBounds keeps the whole-window claim", () => {
    const { layer } = setup([peer({ cursor: { x: 0, y: 0 } })]);
    const wrapped = withPresence<MemoryElement>({ draw() {}, drawOverlay() {} }, layer);
    expect(wrapped.overlayBounds?.()).toBeUndefined();
    const bounded = withPresence<MemoryElement>({ draw() {}, drawOverlay() {}, overlayBounds: () => box(500, 500, 10, 10) }, layer);
    const claim = bounded.overlayBounds?.();
    expect(claim !== undefined && contains(claim, box(500, 500, 10, 10)) && contains(claim, layer.area())).toBe(true);
  });
});
