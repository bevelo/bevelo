/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { createDnd } from "../src/live/dnd";
import { boardZones } from "../src/pure/plugins";
import type { Dnd, DndOptions, DndZone } from "../src/live/dnd";
import { animateSettle } from "../src/live/animate-settle";
import { springSettle } from "../src/live/flip";
import { clonePreview, overlayPreview } from "../src/live/preview";
import type { PreviewStrategy } from "../src/live/preview";
import type { Operation } from "../src/pure/state";

const ROW = 20;
const WIDTH = 100;

function pointer(type: string, x: number, y: number): PointerEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
  for (const [name, value] of [["pointerId", 1], ["isPrimary", true], ["pointerType", "mouse"]] as const) {
    Object.defineProperty(event, name, { value });
  }
  return event as unknown as PointerEvent;
}

function key(target: EventTarget, name: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
}

/** The translate an inline transform paints: the engine's `translate3d` or flip's `translate`. */
function translateOf(el: Element): { x: number; y: number } {
  const match = /translate(?:3d)?\((-?[\d.e-]+)px, (-?[\d.e-]+)px/.exec((el as HTMLElement).style?.transform ?? "");
  return { x: Number(match?.[1] ?? 0), y: Number(match?.[2] ?? 0) };
}

/** jsdom has no layout: a box is declared from the element's place and painted with its inline translate. */
function painted(el: HTMLElement, layout: DOMRect): DOMRect {
  const by = translateOf(el);
  return rect(layout.x + by.x, layout.y + by.y, layout.width, layout.height);
}

/** A fixed preview's layout box is its `left`/`top`. */
function previewRect(el: HTMLElement): DOMRect {
  const width = parseFloat(el.style.width) || WIDTH;
  const height = parseFloat(el.style.height) || ROW;
  return painted(el, rect(parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0, width, height));
}

/** A column at viewport x `left`; each row's box comes from its place among its parent's children. */
function column(keys: readonly string[], left = 0, width = WIDTH): { el: HTMLElement; rows: Map<string, HTMLElement> } {
  const el = document.createElement("ul");
  el.getBoundingClientRect = () => rect(left, 0, width, 400);
  const rows = new Map<string, HTMLElement>();
  for (const k of keys) {
    const row = document.createElement("li");
    row.tabIndex = 0;
    row.getBoundingClientRect = () => {
      const parent = row.parentElement!;
      const box = parent.getBoundingClientRect();
      return painted(row, rect(box.x, [...parent.children].indexOf(row) * ROW, box.width, ROW));
    };
    el.append(row);
    rows.set(k, row);
  }
  document.body.append(el);
  return { el, rows };
}

let frame: ManualFrameLoop;
let dnd: Dnd<Operation> | null = null;

function setup(options: Partial<DndOptions<"move">> = {}): Dnd<"move"> {
  frame = createManualFrameLoop();
  const handle = createDnd({ plugins: [boardZones()], onDrop: () => {}, frame, settle: springSettle(), ...options });
  dnd = handle as unknown as Dnd<Operation>;
  return handle;
}

function register(
  handle: Dnd<"move">,
  id: string,
  keys: readonly string[],
  left = 0,
  width = WIDTH,
): { rows: Map<string, HTMLElement>; zone: DndZone } {
  const col = column(keys, left, width);
  const zone = handle.zone({ id, items: keys });
  zone.attach(col.el);
  for (const [k, row] of col.rows) handle.item(k, row);
  return { rows: col.rows, zone };
}

const tick = (ms = 16): void => frame.advance(ms);
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};
const styles = (els: Iterable<HTMLElement>): string[] => [...els].map((el) => el.getAttribute("style") ?? "");

/** Presses at the centre of `row` and drags by (dx, dy), a frame after each move; returns the release. */
function hold(row: HTMLElement, dx: number, dy: number): () => void {
  const box = row.getBoundingClientRect();
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  row.dispatchEvent(pointer("pointerdown", start.x, start.y));
  document.dispatchEvent(pointer("pointermove", start.x, start.y + 3));
  tick();
  document.dispatchEvent(pointer("pointermove", start.x + dx, start.y + dy));
  tick();
  return () => document.dispatchEvent(pointer("pointerup", start.x + dx, start.y + dy));
}

/** The engine's inverse paint for an element laid out at (x, y) with `width`, painted over `from`. */
const inverse = (from: DOMRect, x: number, y: number, width = WIDTH): string =>
  `translate3d(${from.x - x}px, ${from.y - y}px, 0) scale(${from.width / width}, 1)`;

const boxOf = HTMLElement.prototype.getBoundingClientRect;
const computedOf = window.getComputedStyle;

beforeEach(() => {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    return this.hasAttribute("data-drag-preview") || this.hasAttribute("data-overlay") ? previewRect(this) : boxOf.call(this);
  };
  // A browser serialises a computed transform as a matrix, which is what the engine inverts to measure layout.
  window.getComputedStyle = (el, pseudo) => {
    const style = computedOf.call(window, el, pseudo);
    const by = translateOf(el);
    const transform = (el as HTMLElement).style.transform === "" ? "none" : `matrix(1, 0, 0, 1, ${by.x}, ${by.y})`;
    return new Proxy(style, {
      get: (target, prop) => {
        if (prop === "transform") return transform;
        const value: unknown = Reflect.get(target, prop);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  };
});

afterEach(() => {
  dnd?.dispose();
  dnd = null;
  HTMLElement.prototype.getBoundingClientRect = boxOf;
  window.getComputedStyle = computedOf;
  Reflect.deleteProperty(window, "matchMedia");
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("springSettle", () => {
  const previews: readonly (readonly [string, PreviewStrategy | undefined])[] = [
    ["in-place", undefined],
    ["clone", clonePreview],
    ["overlay", overlayPreview],
  ];
  for (const [name, preview] of previews) {
    it(`springs a committed ${name} drop from where it was painted and leaves no inline styles`, async () => {
      const handle = setup(preview === undefined ? {} : { preview });
      const overlay = document.createElement("div");
      overlay.setAttribute("data-overlay", "");
      Object.assign(overlay.style, { position: "fixed", left: "0px", top: "0px" });
      document.body.append(overlay);
      handle.overlay(overlay);
      const { rows, zone } = register(handle, "list", ["a", "b", "c"]);
      const [a, b, c] = ["a", "b", "c"].map((k) => rows.get(k)!) as [HTMLElement, HTMLElement, HTMLElement];
      const release = hold(a, 0, 45);
      expect(b.style.transform).toBe("translate3d(0px, -20px, 0)");
      const previewEl = name === "in-place" ? a : name === "clone" ? document.querySelector<HTMLElement>("[data-drag-preview]")! : overlay;
      const from = previewEl.getBoundingClientRect();
      release();
      b.after(a);
      zone.update({ id: "list", items: ["b", "a", "c"] });
      tick();
      expect(a.style.transform).toBe(inverse(from, 0, ROW));
      expect(b.style.transform).toBe("translate3d(0px, 0px, 0) scale(1, 1)");
      expect(document.querySelector("[data-drag-preview]")).toBeNull();
      tick(48);
      expect(a.style.transformOrigin).toBe("0 0");
      expect(handle.state.get().phase).toBe("dropping");
      tick(2000);
      await flush();
      expect(handle.state.get().phase).toBe("idle");
      expect(styles([a, b, c])).toEqual(["", "", ""]);
      expect(overlay.style.transform).toBe("");
      expect(overlay.style.visibility).toBe("");
    });
  }

  it("springs the shifted sibling and the dropped item back when the app never commits", async () => {
    vi.useFakeTimers();
    const handle = setup({ commitTimeoutMs: 100 });
    const { rows } = register(handle, "list", ["a", "b", "c"]);
    const [a, b, c] = ["a", "b", "c"].map((k) => rows.get(k)!) as [HTMLElement, HTMLElement, HTMLElement];
    key(a, " ");
    key(a, "ArrowDown");
    tick();
    expect(b.style.transform).toBe("translate3d(0px, -20px, 0)");
    key(a, " ");
    tick(48);
    vi.advanceTimersByTime(100);
    tick();
    expect(b.style.transform).toBe("translate3d(0px, -20px, 0) scale(1, 1)");
    expect(a.style.transform).toBe("translate3d(0px, 20px, 0) scale(1, 1)");
    tick(48);
    const travelled = translateOf(b).y;
    expect(travelled).toBeGreaterThan(-20);
    expect(travelled).toBeLessThan(0);
    tick(2000);
    await flush();
    expect(handle.state.get().phase).toBe("idle");
    expect(styles([a, b, c])).toEqual(["", "", ""]);
  });

  it("snaps at once under reduced motion", async () => {
    Object.defineProperty(window, "matchMedia", { configurable: true, value: (query: string) => ({ matches: query.includes("reduce") }) });
    const handle = setup();
    const { rows, zone } = register(handle, "list", ["a", "b", "c"]);
    const [a, b] = ["a", "b"].map((k) => rows.get(k)!) as [HTMLElement, HTMLElement];
    key(a, " ");
    key(a, "ArrowDown");
    key(a, " ");
    b.after(a);
    zone.update({ id: "list", items: ["b", "a", "c"] });
    tick();
    await flush();
    expect(handle.state.get().phase).toBe("idle");
    expect(styles(rows.values())).toEqual(["", "", ""]);
  });

  it("cancels the spring when a new drag starts and hands every element its own inline transform back", async () => {
    const handle = setup();
    const { rows, zone } = register(handle, "list", ["a", "b", "c"]);
    const [a, b, c] = ["a", "b", "c"].map((k) => rows.get(k)!) as [HTMLElement, HTMLElement, HTMLElement];
    a.style.transform = "translateZ(0px)";
    key(a, " ");
    key(a, "ArrowDown");
    key(a, " ");
    b.after(a);
    zone.update({ id: "list", items: ["b", "a", "c"] });
    tick();
    expect(a.style.transform).toBe("translate3d(0px, -20px, 0) scale(1, 1)");
    tick(48);
    expect(a.style.transformOrigin).toBe("0 0");
    key(c, " ");
    expect(handle.state.get()).toMatchObject({ phase: "dragging", source: { carried: ["c"] } });
    expect(a.style.transform).toBe("translateZ(0px)");
    expect(b.style.transform).toBe("");
    tick();
    expect(a.style.transformOrigin).toBe("");
    key(c, "ArrowUp");
    tick();
    expect(a.style.transform).toBe("translate3d(0px, 20px, 0)");
    key(c, "Escape");
    tick(2000);
    await flush();
    expect(handle.state.get().phase).toBe("idle");
    expect(styles([b, c])).toEqual(["", ""]);
    expect(a.style.transform).toBe("translateZ(0px)");
    expect(a.style.transformOrigin).toBe("");
  });

  it("springs a card across zones from the clone into its new column", async () => {
    const handle = setup({ preview: clonePreview });
    const todo = register(handle, "todo", ["a", "b"]);
    const done = register(handle, "done", ["x"], 200);
    const [a, b, x] = [todo.rows.get("a")!, todo.rows.get("b")!, done.rows.get("x")!];
    const release = hold(a, 200, 20);
    const from = document.querySelector<HTMLElement>("[data-drag-preview]")!.getBoundingClientRect();
    release();
    x.after(a);
    todo.zone.update({ id: "todo", items: ["b"] });
    done.zone.update({ id: "done", items: ["x", "a"] });
    tick();
    expect(a.style.transform).toBe(inverse(from, 200, ROW));
    expect(b.style.transform).toBe("translate3d(0px, 0px, 0) scale(1, 1)");
    tick(2000);
    await flush();
    expect(handle.state.get().phase).toBe("idle");
    expect(styles([a, b, x])).toEqual(["", "", ""]);
  });

  it("paints the same translate and scale inverse the spring starts from when a card changes width", async () => {
    const handle = setup({ preview: clonePreview });
    const todo = register(handle, "todo", ["a", "b"]);
    const done = register(handle, "done", ["x"], 200, 160);
    const a = todo.rows.get("a")!;
    const release = hold(a, 200, 20);
    const from = document.querySelector<HTMLElement>("[data-drag-preview]")!.getBoundingClientRect();
    release();
    done.rows.get("x")!.after(a);
    todo.zone.update({ id: "todo", items: ["b"] });
    done.zone.update({ id: "done", items: ["x", "a"] });
    tick();
    expect(a.style.transform).toBe(inverse(from, 200, ROW, 160));
    expect(a.style.transformOrigin).toBe("0 0");
    tick(1);
    const scale = Number(/scale\((-?[\d.e-]+),/.exec(a.style.transform)?.[1]);
    expect(scale).toBeCloseTo(WIDTH / 160, 2);
    tick(2000);
    await flush();
    expect(handle.state.get().phase).toBe("idle");
    expect(a.getAttribute("style") ?? "").toBe("");
  });
});

interface Run {
  readonly el: Element;
  readonly keyframes: Keyframe[];
  readonly options: KeyframeAnimationOptions;
  finish(): void;
  cancelled: boolean;
}

describe("animateSettle", () => {
  let runs: Run[] = [];
  const keyframesOf = (el: Element): Keyframe[] | undefined => runs.find((run) => run.el === el)?.keyframes;
  const finishAll = async (): Promise<void> => {
    for (const run of runs) run.finish();
    await flush();
  };

  beforeEach(() => {
    runs = [];
    Element.prototype.animate = function (this: Element, keyframes, options) {
      let finish: () => void = () => {};
      let fail: (reason: unknown) => void = () => {};
      const finished = new Promise<void>((resolve, reject) => {
        finish = resolve;
        fail = reject;
      });
      const run: Run = { el: this, keyframes: keyframes as Keyframe[], options: options as KeyframeAnimationOptions, finish, cancelled: false };
      runs.push(run);
      return {
        finished,
        cancel() {
          run.cancelled = true;
          fail(new DOMException("cancelled", "AbortError"));
        },
      } as unknown as Animation;
    };
  });

  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "animate");
  });

  it("animates every moved item from its inverse on one timing and leaves no inline styles", async () => {
    const handle = setup({ preview: clonePreview, settle: animateSettle() });
    const { rows, zone } = register(handle, "list", ["a", "b", "c"]);
    const [a, b, c] = ["a", "b", "c"].map((k) => rows.get(k)!) as [HTMLElement, HTMLElement, HTMLElement];
    const release = hold(a, 0, 45);
    const from = document.querySelector<HTMLElement>("[data-drag-preview]")!.getBoundingClientRect();
    release();
    b.after(a);
    zone.update({ id: "list", items: ["b", "a", "c"] });
    tick();
    expect(keyframesOf(a)).toEqual([{ transform: inverse(from, 0, ROW) }, { transform: "none" }]);
    expect(keyframesOf(b)).toEqual([{ transform: "translate3d(0px, 0px, 0) scale(1, 1)" }, { transform: "none" }]);
    expect(keyframesOf(c)).toEqual([{ transform: "translate3d(0px, -20px, 0) scale(1, 1)" }, { transform: "none" }]);
    expect(new Set(runs.map((run) => JSON.stringify(run.options)))).toEqual(
      new Set([JSON.stringify({ duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" })]),
    );
    tick(1000);
    await flush();
    expect(handle.state.get().phase).toBe("dropping");
    await finishAll();
    expect(handle.state.get().phase).toBe("idle");
    expect(styles([a, b, c])).toEqual(["", "", ""]);
  });

  it("animates the shifted sibling and the dropped item back when the app never commits", async () => {
    vi.useFakeTimers();
    const handle = setup({ commitTimeoutMs: 100, settle: animateSettle({ duration: 120, easing: "linear" }) });
    const { rows } = register(handle, "list", ["a", "b", "c"]);
    const [a, b, c] = ["a", "b", "c"].map((k) => rows.get(k)!) as [HTMLElement, HTMLElement, HTMLElement];
    key(a, " ");
    key(a, "ArrowDown");
    tick();
    key(a, " ");
    vi.advanceTimersByTime(100);
    tick();
    expect(keyframesOf(a)).toEqual([{ transform: "translate3d(0px, 20px, 0) scale(1, 1)" }, { transform: "none" }]);
    expect(keyframesOf(b)).toEqual([{ transform: "translate3d(0px, -20px, 0) scale(1, 1)" }, { transform: "none" }]);
    expect(runs[0]?.options).toEqual({ duration: 120, easing: "linear" });
    await finishAll();
    expect(handle.state.get().phase).toBe("idle");
    expect(styles([a, b, c])).toEqual(["", "", ""]);
  });

  it("with measure all, glides an item the commit moved without a shift, and leaves still ones alone", () => {
    const handle = setup({ settle: animateSettle({ measure: "all" }) });
    const { rows, zone } = register(handle, "list", ["a", "b", "c"]);
    const other = register(handle, "other", ["p", "q"], 300);
    const [a, b] = ["a", "b"].map((k) => rows.get(k)!) as [HTMLElement, HTMLElement];
    const [p, q] = ["p", "q"].map((k) => other.rows.get(k)!) as [HTMLElement, HTMLElement];
    key(a, " ");
    key(a, "ArrowDown");
    key(a, " ");
    b.after(a);
    p.before(document.createElement("li"), document.createElement("li"));
    zone.update({ id: "list", items: ["b", "a", "c"] });
    tick();
    expect(keyframesOf(p)).toEqual([{ transform: "translate3d(0px, -40px, 0) scale(1, 1)" }, { transform: "none" }]);
    expect(keyframesOf(q)).toEqual([{ transform: "translate3d(0px, -40px, 0) scale(1, 1)" }, { transform: "none" }]);
    expect(keyframesOf(rows.get("c")!)).toBeUndefined();
  });

  it("glides the elements also names that the commit moved", () => {
    const header = document.createElement("li");
    const handle = setup({ settle: animateSettle({ also: () => [header] }) });
    const { rows, zone } = register(handle, "list", ["a", "b", "c"]);
    const [a, b] = ["a", "b"].map((k) => rows.get(k)!) as [HTMLElement, HTMLElement];
    let top = 100;
    header.getBoundingClientRect = () => rect(0, top, WIDTH, ROW);
    document.body.append(header);
    key(a, " ");
    key(a, "ArrowDown");
    key(a, " ");
    b.after(a);
    top = 80;
    zone.update({ id: "list", items: ["b", "a", "c"] });
    tick();
    expect(keyframesOf(header)).toEqual([{ transform: "translate3d(0px, 20px, 0) scale(1, 1)" }, { transform: "none" }]);
    header.remove();
  });

  it("only translates with scale false", () => {
    const handle = setup({ settle: animateSettle({ scale: false }) });
    const { rows, zone } = register(handle, "list", ["a", "b", "c"]);
    const [a, b] = ["a", "b"].map((k) => rows.get(k)!) as [HTMLElement, HTMLElement];
    key(a, " ");
    key(a, "ArrowDown");
    key(a, " ");
    b.after(a);
    zone.update({ id: "list", items: ["b", "a", "c"] });
    tick();
    expect(keyframesOf(a)).toEqual([{ transform: "translate3d(0px, -20px, 0)" }, { transform: "none" }]);
    expect(keyframesOf(b)).toEqual([{ transform: "translate3d(0px, 20px, 0)" }, { transform: "none" }]);
  });

  it("snaps at once under reduced motion", async () => {
    Object.defineProperty(window, "matchMedia", { configurable: true, value: (query: string) => ({ matches: query.includes("reduce") }) });
    const handle = setup({ settle: animateSettle() });
    const { rows, zone } = register(handle, "list", ["a", "b", "c"]);
    const [a, b] = ["a", "b"].map((k) => rows.get(k)!) as [HTMLElement, HTMLElement];
    key(a, " ");
    key(a, "ArrowDown");
    key(a, " ");
    b.after(a);
    zone.update({ id: "list", items: ["b", "a", "c"] });
    tick();
    await flush();
    expect(runs).toEqual([]);
    expect(handle.state.get().phase).toBe("idle");
    expect(styles(rows.values())).toEqual(["", "", ""]);
  });

  it("cancels every running animation when a new drag starts", async () => {
    const handle = setup({ settle: animateSettle() });
    const { rows, zone } = register(handle, "list", ["a", "b", "c"]);
    const [a, b, c] = ["a", "b", "c"].map((k) => rows.get(k)!) as [HTMLElement, HTMLElement, HTMLElement];
    key(a, " ");
    key(a, "ArrowDown");
    key(a, " ");
    b.after(a);
    zone.update({ id: "list", items: ["b", "a", "c"] });
    tick();
    expect(runs).toHaveLength(2);
    key(c, " ");
    expect(runs.map((run) => run.cancelled)).toEqual([true, true]);
    expect(handle.state.get()).toMatchObject({ phase: "dragging", source: { carried: ["c"] } });
    expect(styles([a, b])).toEqual(["", ""]);
    key(c, "Escape");
    tick();
    await finishAll();
    expect(handle.state.get().phase).toBe("idle");
    expect(styles([a, b, c])).toEqual(["", "", ""]);
  });

  it("animates a card across zones with the scale its new column's width needs", async () => {
    const handle = setup({ preview: clonePreview, settle: animateSettle() });
    const todo = register(handle, "todo", ["a", "b"]);
    const done = register(handle, "done", ["x"], 200, 160);
    const [a, b, x] = [todo.rows.get("a")!, todo.rows.get("b")!, done.rows.get("x")!];
    const release = hold(a, 200, 20);
    const from = document.querySelector<HTMLElement>("[data-drag-preview]")!.getBoundingClientRect();
    release();
    x.after(a);
    todo.zone.update({ id: "todo", items: ["b"] });
    done.zone.update({ id: "done", items: ["x", "a"] });
    tick();
    expect(keyframesOf(a)).toEqual([{ transform: inverse(from, 200, ROW, 160) }, { transform: "none" }]);
    expect(a.style.transformOrigin).toBe("0 0");
    expect(keyframesOf(b)).toEqual([{ transform: "translate3d(0px, 0px, 0) scale(1, 1)" }, { transform: "none" }]);
    await finishAll();
    expect(handle.state.get().phase).toBe("idle");
    expect(styles([a, b, x])).toEqual(["", "", ""]);
  });
});
