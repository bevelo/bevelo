/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vite-plus/test";
import { canMeasureLayout, getClientRect } from "../src/measure";
import { createPointerTracker } from "../src/pointer";
import { createStore } from "../src/pure/store";
import { observeSize } from "../src/scroll";
import { forall, gen } from "../../../scripts/lib/verify-kit";

type Box = { x: number; y: number; width: number; height: number };

const ORIGIN_X: Record<string, number> = { left: 0, center: 50, right: 100 };
const ORIGIN_Y: Record<string, number> = { top: 0, center: 50, bottom: 100 };

// A minimal element whose computed style carries a transform and a transform-origin, and whose
// bounding rect is the painted box that the transform produces about that origin.
function transformedElement(
  layout: Box,
  scaleX: number,
  scaleY: number,
  tx: number,
  ty: number,
  originX: number,
  originY: number,
  originCss: string,
  transformCss: string,
): Element {
  const ox = (originX / 100) * layout.width;
  const oy = (originY / 100) * layout.height;
  const painted = {
    x: layout.x + ox * (1 - scaleX) + tx,
    y: layout.y + oy * (1 - scaleY) + ty,
    width: layout.width * scaleX,
    height: layout.height * scaleY,
  };
  const style = { transform: transformCss, transformOrigin: originCss } as CSSStyleDeclaration;
  return {
    getBoundingClientRect: () => ({
      ...painted,
      top: painted.y,
      left: painted.x,
      right: painted.x + painted.width,
      bottom: painted.y + painted.height,
      toJSON: () => painted,
    }),
    ownerDocument: { defaultView: { getComputedStyle: () => style } },
  } as unknown as Element;
}

describe("runtime historical fix regressions (property-based)", () => {
  it("0f7dd28b: keyword transform-origins measure the same layout box as their percentages", () => {
    forall(
      gen.record({
        x: gen.int(-200, 500),
        y: gen.int(-200, 500),
        width: gen.int(10, 400),
        height: gen.int(10, 400),
        scaleX: gen.pick([0.5, 0.75, 1.25, 2]),
        scaleY: gen.pick([0.5, 1.5, 2]),
        tx: gen.int(-80, 80),
        ty: gen.int(-80, 80),
        kx: gen.pick(Object.keys(ORIGIN_X)),
        ky: gen.pick(Object.keys(ORIGIN_Y)),
      }),
      (v) => {
        const layout = { x: v.x, y: v.y, width: v.width, height: v.height };
        const originX = ORIGIN_X[v.kx]!;
        const originY = ORIGIN_Y[v.ky]!;
        const el = transformedElement(
          layout,
          v.scaleX,
          v.scaleY,
          v.tx,
          v.ty,
          originX,
          originY,
          `${v.kx} ${v.ky}`,
          `matrix(${v.scaleX}, 0, 0, ${v.scaleY}, ${v.tx}, ${v.ty})`,
        );
        expect(canMeasureLayout(el)).toBe(true);
        const recovered = getClientRect(el, { ignoreTransform: true });
        expect(recovered.x).toBeCloseTo(layout.x, 6);
        expect(recovered.y).toBeCloseTo(layout.y, 6);
        expect(recovered.width).toBeCloseTo(layout.width, 6);
        expect(recovered.height).toBeCloseTo(layout.height, 6);
      },
      { runs: 200 },
    );
  });

  it("0f7dd28b: a mirrored (negative-scale) element is reported unmeasurable, whatever its origin", () => {
    forall(
      gen.record({
        width: gen.int(10, 400),
        height: gen.int(10, 400),
        scaleX: gen.pick([-0.5, -1, -2]),
        scaleY: gen.pick([0.5, 1, 2]),
        kx: gen.pick(Object.keys(ORIGIN_X)),
        ky: gen.pick(Object.keys(ORIGIN_Y)),
      }),
      (v) => {
        const el = transformedElement(
          { x: 0, y: 0, width: v.width, height: v.height },
          v.scaleX,
          v.scaleY,
          0,
          0,
          ORIGIN_X[v.kx]!,
          ORIGIN_Y[v.ky]!,
          `${v.kx} ${v.ky}`,
          `matrix(${v.scaleX}, 0, 0, ${v.scaleY}, 0, 0)`,
        );
        expect(canMeasureLayout(el)).toBe(false);
      },
      { runs: 100 },
    );
  });

  it("0397550f: a notification reaches each listener subscribed at dispatch time, and skips ones subscribed during it", () => {
    forall(
      gen.record({
        leave: gen.array(gen.bool(), 1, 6),
        spawn: gen.array(gen.bool(), 1, 6),
      }),
      ({ leave, spawn }) => {
        const store = createStore<number, number>((state, event) => state + event, 0);
        const calls = new Map<string, number>();
        const spawned: string[] = [];
        leave.forEach((leaveAfterCall, i) => {
          const key = `listener-${i}`;
          calls.set(key, 0);
          const unsubscribe = store.subscribe(() => {
            calls.set(key, (calls.get(key) ?? 0) + 1);
            if (leaveAfterCall) unsubscribe();
            if (spawn[i]) {
              const late = `late-${i}`;
              spawned.push(late);
              store.subscribe(() => calls.set(late, (calls.get(late) ?? 0) + 1));
            }
          });
        });
        store.dispatch(1);
        leave.forEach((_, i) => expect(calls.get(`listener-${i}`)).toBe(1));
        for (const late of spawned) expect(calls.get(late)).toBeUndefined();
      },
      { runs: 200 },
    );
  });

  it("3be7989c: a press refused by an outer capture attachment is not claimed, so an inner handle activates", () => {
    const ptr = (type: string, x: number, y: number): PointerEvent => {
      const ev = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
      Object.defineProperty(ev, "pointerId", { value: 1 });
      Object.defineProperty(ev, "isPrimary", { value: true });
      return ev as unknown as PointerEvent;
    };
    forall(
      gen.record({
        distance: gen.int(2, 10),
        extra: gen.int(1, 10),
      }),
      ({ distance, extra }) => {
        const outer = document.createElement("div");
        const inner = document.createElement("span");
        outer.append(inner);
        document.body.append(outer);
        const phases: string[] = [];
        const tracker = createPointerTracker({
          activation: (event) => (event.currentTarget === outer ? null : { distance }),
          onSignal: (s) => phases.push(s.phase),
        });
        tracker.attach(outer);
        tracker.attach(inner);

        inner.dispatchEvent(ptr("pointerdown", 0, 0));
        document.dispatchEvent(ptr("pointermove", distance + extra, 0));
        expect(phases).toEqual(["press", "activate"]);
        expect(tracker.active).toBe(true);
        document.dispatchEvent(ptr("pointerup", distance + extra, 0));
        tracker.dispose();
        outer.remove();
      },
      { runs: 40, seed: 0x3be79 },
    );
  });

  it("65a00848: observeSize on a template-cloned element with a windowless ownerDocument falls back to window document", () => {
    vi.useFakeTimers();
    const OriginalRO = globalThis.ResizeObserver;
    const OriginalWinRO = window.ResizeObserver;
    let capturedCb: ((entries: ResizeObserverEntry[]) => void) | undefined;
    const observed = new Set<Element>();
    class FakeObserver {
      constructor(cb: (entries: ResizeObserverEntry[]) => void) {
        capturedCb = cb;
      }
      observe(el: Element) {
        observed.add(el);
      }
      unobserve(el: Element) {
        observed.delete(el);
      }
      disconnect() {
        observed.clear();
      }
    }
    vi.stubGlobal("ResizeObserver", FakeObserver);
    Object.assign(window, { ResizeObserver: FakeObserver });

    try {
      forall(
        gen.record({
          width: gen.int(40, 400),
          height: gen.int(20, 300),
        }),
        ({ width, height }) => {
          observed.clear();
          const tpl = document.createElement("template");
          const clone = document.createElement("div");
          Object.defineProperty(clone, "ownerDocument", {
            value: tpl.content.ownerDocument,
            configurable: true,
          });
          const seen: { width: number; height: number }[] = [];
          const stop = observeSize(clone, (size) => seen.push(size));
          expect(observed.has(clone)).toBe(true);
          capturedCb?.([
            {
              target: clone,
              borderBoxSize: [{ inlineSize: width, blockSize: height }],
              contentRect: { width, height },
            } as unknown as ResizeObserverEntry,
          ]);
          vi.advanceTimersByTime(32);
          expect(seen).toEqual([{ width, height }]);
          stop();
        },
        { runs: 25, seed: 0x65a00 },
      );
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      globalThis.ResizeObserver = OriginalRO;
      Object.assign(window, { ResizeObserver: OriginalWinRO });
    }
  });
});
