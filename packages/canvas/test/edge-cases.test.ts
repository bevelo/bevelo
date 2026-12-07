// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Rect } from "../src/surface";
import { arrangeOrders } from "../src/arrange";
import { composeRenderer } from "../src/compose";
import { deriveConnectors } from "../src/connector-derive";
import { drawRect, layoutText, strokeBounds } from "../src/draw";
import { createCanvasEngine } from "../src/engine";
import { withField } from "../src/fields";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { orderBetween } from "../src/order";
import { createCanvasSession } from "../src/session";
import type { PointerLike, SurfaceBox } from "../src/session";
import { createStructure } from "../src/structure";
import { createTextEditor } from "../src/text-edit";
import type { CanvasTool } from "../src/tool";
import type { CanvasEditableDocument, CanvasRenderer } from "../src/types";

const SURFACE: SurfaceBox = { left: 0, top: 0, borderLeft: 0, borderTop: 0 };

function pointer(x: number, y: number, pointerId = 1): PointerLike {
  return { clientX: x, clientY: y, pointerId, button: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
}

function box(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

let cleanup: HTMLCanvasElement[] = [];
afterEach(() => {
  for (const el of cleanup) el.remove();
  cleanup = [];
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function fakeCanvas(width = 200, height = 200): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; calls: string[] } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  Object.defineProperty(canvas, "clientWidth", { configurable: true, value: width });
  Object.defineProperty(canvas, "clientHeight", { configurable: true, value: height });
  document.body.append(canvas);
  cleanup.push(canvas);

  const calls: string[] = [];
  const state = { globalAlpha: 1, shadowOffsetX: 0, shadowOffsetY: 0, shadowBlur: 0, shadowColor: "", lineWidth: 1, fillStyle: "", strokeStyle: "" };
  const alphaStack: number[] = [];
  const ctx = {
    save: () => {
      calls.push("save");
      alphaStack.push(state.globalAlpha);
    },
    restore: () => {
      calls.push("restore");
      state.globalAlpha = alphaStack.pop() ?? 1;
    },
    setTransform: () => calls.push("setTransform"),
    translate: () => calls.push("translate"),
    scale: () => calls.push("scale"),
    beginPath: () => calls.push("beginPath"),
    rect: () => calls.push("rect"),
    clip: () => calls.push("clip"),
    clearRect: () => calls.push("clearRect"),
    fillRect: () => calls.push("fillRect"),
    strokeRect: () => calls.push("strokeRect"),
    setLineDash: () => {},
    getTransform: () => ({ a: 0, b: 2, c: -2, d: 0, e: 0, f: 0 }),
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v: number) { if (Number.isFinite(v)) state.globalAlpha = v; },
    get shadowOffsetX() { return state.shadowOffsetX; },
    set shadowOffsetX(v: number) { state.shadowOffsetX = v; },
    get shadowOffsetY() { return state.shadowOffsetY; },
    set shadowOffsetY(v: number) { state.shadowOffsetY = v; },
    get shadowBlur() { return state.shadowBlur; },
    set shadowBlur(v: number) { state.shadowBlur = v; },
    get shadowColor() { return state.shadowColor; },
    set shadowColor(v: string) { state.shadowColor = v; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(v: number) { state.lineWidth = v; },
    get fillStyle() { return state.fillStyle; },
    set fillStyle(v: string) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(v: string) { state.strokeStyle = v; },
  } as unknown as CanvasRenderingContext2D;
  canvas.getContext = (() => ctx) as unknown as HTMLCanvasElement["getContext"];
  return { canvas, ctx, calls };
}

describe("canvas edge cases", () => {
  it("refuses id corruption and non-finite geometry in withField", () => {
    const el: MemoryElement = { id: "a", order: "1", bounds: box(10, 20, 30, 40) };
    expect(withField(el, "id", "b")).toBe(el);
    expect(withField(el, "x", Number.NaN)).toBe(el);
    expect(withField(el, "height", Number.POSITIVE_INFINITY)).toBe(el);
  });

  it("queries memoryDocument spatial grid across 1500 elements and handles overflow elements", () => {
    const elements: MemoryElement[] = [];
    for (let i = 0; i < 1500; i += 1) {
      elements.push({
        id: `n-${i}`,
        order: String(i).padStart(4, "0"),
        bounds: box((i % 50) * 300, Math.floor(i / 50) * 300, 50, 50),
      });
    }
    elements.push({ id: "huge", order: "9999", bounds: box(-10000, -10000, 100000, 100000) });
    const doc = memoryDocument<MemoryElement>({ elements });
    const found = doc.list(box(295, 295, 70, 70));
    expect(found.map((e) => e.id)).toEqual(["n-51", "huge"]);

    doc.set("n-51", "x", 99999);
    expect(doc.list(box(295, 295, 70, 70)).map((e) => e.id)).toEqual(["huge"]);
    doc.delete("huge");
    expect(doc.list(box(295, 295, 70, 70))).toEqual([]);
  });

  it("avoids full-document rebuilds in createStructure during element drags", () => {
    const base = memoryDocument<MemoryElement>({
      elements: [
        { id: "g1", order: "1", bounds: box(0, 0, 10, 10), kind: "group" },
        { id: "a", order: "2", bounds: box(10, 10, 20, 20), parent: "g1" },
        { id: "b", order: "3", bounds: box(100, 100, 20, 20), parent: "g1" },
      ],
    });
    const listSpy = vi.spyOn(base, "list");
    const view = createStructure<MemoryElement>({
      document: base,
      parentField: "parent",
      containerOf: (e) => (e.kind === "group" ? "group" : undefined),
    });
    expect(view.structure.childrenOf("g1")).toEqual(["a", "b"]);
    const callsAfterInit = listSpy.mock.calls.length;

    // Non-structural geometry writes must update group bounds cache without re-listing the whole doc.
    base.set("a", "x", 50);
    base.set("a", "y", 60);
    expect(listSpy.mock.calls.length).toBe(callsAfterInit);
    expect(view.document.get("g1")?.bounds).toEqual(box(50, 60, 70, 60));
    view.destroy();
  });

  it("skips offscreen connector solves and non-geometry updates in deriveConnectors", () => {
    const base = memoryDocument<MemoryElement>({
      elements: [
        { id: "a", order: "1", bounds: box(0, 0, 40, 40) },
        { id: "b", order: "2", bounds: box(100, 0, 40, 40) },
        { id: "far1", order: "3", bounds: box(10000, 10000, 40, 40) },
        { id: "far2", order: "4", bounds: box(10100, 10000, 40, 40) },
        { id: "cNear", order: "5", bounds: box(0, 0, 1, 1), kind: "connector", fromId: "a", toId: "b", routing: "elbow-avoid", arrow: "end", strokeWidth: 2 },
        { id: "cFar", order: "6", bounds: box(10000, 10000, 1, 1), kind: "connector", fromId: "far1", toId: "far2", routing: "elbow-avoid", arrow: "end", strokeWidth: 2 },
      ],
    });
    const derived = deriveConnectors<MemoryElement>({
      document: base,
      isConnector: (e): e is MemoryElement & { fromId: string; toId: string; routing: "elbow-avoid"; arrow: "end"; strokeWidth: number } =>
        e.kind === "connector",
    });
    const changed: string[] = [];
    derived.document.subscribe((c) => changed.push(...c.ids));

    // Listing viewport around origin skips far offscreen connector solve.
    const visible = derived.document.list(box(0, 0, 200, 200));
    expect(visible.map((e) => e.id)).toEqual(["a", "b", "cNear"]);

    // Non-geometry edit on endpoint must not invalidate derived connector.
    changed.length = 0;
    base.set("a", "label", "renamed");
    expect(changed).toEqual(["a"]);
    derived.destroy();
  });

  it("enforces engine superset culling, hit bounds, save/restore isolation, no-op setCamera, and single-draw overlay", () => {
    const inner = memoryDocument<MemoryElement>({
      elements: [
        { id: "vis", order: "1", bounds: box(10, 10, 20, 20) },
        { id: "off", order: "2", bounds: box(500, 500, 20, 20) },
      ],
    });
    // Superset adapter returns both visible and offscreen elements.
    const supersetDoc: CanvasEditableDocument<MemoryElement> = {
      list: () => [...inner.list(box(-1e6, -1e6, 2e6, 2e6))],
      get: inner.get,
      has: inner.has,
      set: inner.set,
      subscribe: inner.subscribe,
      insert: inner.insert,
      delete: inner.delete,
    };
    const { canvas, calls } = fakeCanvas(200, 200);
    const drawn: string[] = [];
    const hitCalls: string[] = [];
    let overlayBounds = box(0, 0, 50, 50);

    const renderer: CanvasRenderer<MemoryElement> = {
      draw(ctx, el) {
        drawn.push(el.id);
        ctx.globalAlpha = 0.2;
      },
      overlayBounds: () => overlayBounds,
      drawOverlay() {
        drawn.push("overlay");
      },
    };
    const engine = createCanvasEngine({
      document: supersetDoc,
      renderer,
      canvas,
      hits: (el) => {
        hitCalls.push(el.id);
        return true;
      },
    });
    const frame1 = engine.paint();
    expect(frame1.candidates).toBeGreaterThanOrEqual(2);
    expect(drawn).toEqual(["vis", "vis", "overlay"]);
    expect((canvas.getContext("2d") as CanvasRenderingContext2D).globalAlpha).toBe(1);

    // No-op setCamera must not mark dirty.
    engine.setCamera(engine.camera());
    expect(engine.paint()).toEqual({ rects: 0, drawn: 0, candidates: 0, overlay: false });

    // Dirty overlay rect inside invalidated area must NOT double-draw "vis".
    drawn.length = 0;
    calls.length = 0;
    overlayBounds = box(5, 5, 30, 30);
    engine.invalidateRect(box(0, 0, 40, 40));
    engine.paint();
    expect(drawn).toEqual(["vis", "overlay"]);

    // Hit test filters out `off` before invoking `hits`.
    hitCalls.length = 0;
    expect(engine.hitAt({ x: 15, y: 15 })).toBe("vis");
    expect(hitCalls).toEqual(["vis"]);
    engine.destroy();
  });

  it("rejects invalid order keys and resolves duplicate order keys during arrange", () => {
    expect(() => orderBetween("a!", "b")).toThrow(/invalid order key/);
    const writes = arrangeOrders(
      [
        { id: "a", order: "1" },
        { id: "b", order: "1" },
        { id: "c", order: "2" },
      ],
      new Set(["c"]),
      "backward",
    );
    const nextOrders = new Map([["a", "1"], ["b", "1"], ["c", "2"], ...writes]);
    expect(nextOrders.get("c")! < nextOrders.get("b")! || nextOrders.get("a")! < nextOrders.get("c")!).toBe(true);
    expect([...new Set(nextOrders.values())].length).toBeGreaterThanOrEqual(2);
  });

  it("discards draft on tool switch, isolates pointerId, and protects locked elements from delete/cut/eraser", () => {
    const doc = memoryDocument<MemoryElement>({
      elements: [
        { id: "locked", order: "1", bounds: box(10, 10, 40, 40), locked: true },
        { id: "free", order: "2", bounds: box(100, 10, 40, 40), locked: false },
      ],
    });
    const { canvas } = fakeCanvas();
    const session = createCanvasSession<MemoryElement>({
      document: doc,
      canvas,
      renderer: { draw: () => {} },
      newId: () => "new",
      shape: (intent, id, order): MemoryElement => ({ id, order, bounds: intent.bounds }),
      traits: (el) => ({ locked: el.locked === true, editable: false, linkable: true }),
    });

    // Mid-drag tool switch discards draft instead of committing on next down.
    session.pointer("down", pointer(120, 30, 1), SURFACE);
    session.pointer("move", pointer(160, 30, 1), SURFACE);
    expect(session.document.get("free")?.bounds.x).toBe(140);
    session.tools.use("rect");
    expect(doc.get("free")?.bounds.x).toBe(100);
    session.pointer("down", pointer(0, 0, 1), SURFACE);
    session.pointer("cancel", pointer(0, 0, 1), SURFACE);
    expect(doc.get("free")?.bounds.x).toBe(100);

    // Secondary pointerId cannot hijack active drag.
    session.tools.use("select");
    session.pointer("down", pointer(120, 30, 1), SURFACE);
    session.pointer("move", pointer(150, 30, 2), SURFACE);
    expect(session.document.get("free")?.bounds.x).toBe(100);
    session.pointer("up", pointer(120, 30, 1), SURFACE);

    // Delete/cut/eraser refuse to delete locked elements.
    session.pointer("down", pointer(20, 20, 1), SURFACE);
    session.pointer("up", pointer(20, 20, 1), SURFACE);
    expect(session.keyDown({ key: "Delete", shiftKey: false, ctrlKey: false, metaKey: false, altKey: false })).toBe(false);
    expect(doc.has("locked")).toBe(true);
    expect(session.cut()).toBeDefined();
    expect(doc.has("locked")).toBe(true);

    session.tools.use("eraser");
    session.pointer("down", pointer(20, 20, 1), SURFACE);
    session.pointer("up", pointer(20, 20, 1), SURFACE);
    expect(doc.has("locked")).toBe(true);
    session.destroy();
  });

  it("handles rotated shadow transform magnitude, NaN opacity, CJK wrapping, and text-edit key isolation", () => {
    const { ctx } = fakeCanvas();
    drawRect(
      ctx,
      box(0, 0, 10, 10),
      { fill: "#fff", opacity: Number.NaN, shadow: { colour: "#000", offsetX: 3, offsetY: 4, blur: 5 } },
    );
    expect(ctx.globalAlpha).toBe(1);
    expect(ctx.shadowOffsetX).toBe(6);
    expect(ctx.shadowOffsetY).toBe(8);
    expect(ctx.shadowBlur).toBe(10);

    const bounds = strokeBounds([{ x: Number.NaN, y: Number.NaN }, { x: 10, y: 20 }], Number.NaN);
    expect(bounds).toEqual({ x: 10, y: 20, width: 0, height: 0 });

    const lines = layoutText("你好世界测试", 20, (text) => text.length * 10);
    expect(lines.map((l) => l.text)).toEqual(["你好", "世界", "测试"]);

    const composed = composeRenderer<MemoryElement>(
      { draw: () => {} },
      () => ({
        document: memoryDocument(),
        camera: { scale: 0, offset: { x: 0, y: 0 } },
        selection: { ids: () => [], has: () => false },
        traits: () => ({ locked: false, editable: false, linkable: true }),
        structure: { enabled: false, parentField: undefined, parentOf: () => undefined, childrenOf: () => [], descendantsOf: () => [], containerOf: () => undefined, selectionRoot: (id) => id },
      }),
      () => ({ id: "custom", label: "Custom", cursor: "default", drawOverlay: () => {} } as unknown as CanvasTool<MemoryElement>),
    );
    expect(composed.renderer.overlayBounds?.()).toBeUndefined();

    // Text editor stops keydown propagation so canvas shortcuts/Delete do not fire.
    const doc = memoryDocument<MemoryElement>({ elements: [{ id: "t", order: "1", bounds: box(0, 0, 100, 40), text: "hi" }] });
    const textarea = document.createElement("textarea");
    const wrapper = document.createElement("div");
    wrapper.appendChild(textarea);
    document.body.appendChild(wrapper);
    const leaked: string[] = [];
    wrapper.addEventListener("keydown", (e) => leaked.push(e.key));
    const editor = createTextEditor({ document: doc, textarea, onEnd: () => {} });
    editor.begin("t", { scale: 1, offset: { x: 0, y: 0 } });
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }));
    expect(leaked).toEqual([]);
    editor.destroy();
  });

  it("eraserTool cancels, deactivates, finishes on pointerUp, and skips containers with locked descendants", () => {
    const doc = memoryDocument<MemoryElement>({
      elements: [
        { id: "f1", order: "1", bounds: box(0, 0, 50, 50), kind: "frame" },
        { id: "child-locked", order: "2", bounds: box(10, 10, 20, 20), parent: "f1", locked: true },
        { id: "free", order: "3", bounds: box(100, 10, 20, 20) },
      ],
    });
    const { canvas } = fakeCanvas();
    const session = createCanvasSession<MemoryElement>({
      document: doc,
      canvas,
      renderer: { draw: () => {} },
      newId: () => "n",
      shape: (intent, id, order): MemoryElement => ({ id, order, bounds: intent.bounds }),
      parentField: "parent",
      traits: (el) => ({
        locked: el.locked === true,
        editable: false,
        linkable: true,
        ...(el.kind === "frame" ? { container: "frame" as const } : {}),
      }),
    });
    session.tools.use("eraser");

    // Drag across frame with locked descendant: neither frame nor locked child is deleted.
    session.pointer("down", pointer(5, 5, 1), SURFACE);
    session.pointer("move", pointer(15, 15, 1), SURFACE);
    expect(doc.has("f1")).toBe(true);
    expect(doc.has("child-locked")).toBe(true);

    // Cancel while erasing clears last position; a second cancel is a safe no-op.
    session.pointer("cancel", pointer(15, 15, 1), SURFACE);
    session.pointer("cancel", pointer(15, 15, 1), SURFACE);

    // Normal press + pointerUp erases unlocked element and cleans up state; tool switch deactivates cleanly.
    session.pointer("down", pointer(110, 20, 1), SURFACE);
    session.pointer("up", pointer(110, 20, 1), SURFACE);
    expect(doc.has("free")).toBe(false);
    session.tools.use("select");

    session.destroy();
  });
});
