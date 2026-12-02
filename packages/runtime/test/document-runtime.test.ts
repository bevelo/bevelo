/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createEnvironment } from "../src/env";
import { createFrameLoop } from "../src/frame";
import {
  disposeDocumentRuntime, environmentOf, frameLoopOf, getDocumentRuntime, rectCacheOf,
} from "../src/document-runtime";
import { createRectCache } from "../src/measure";

vi.mock("../src/env", async (importActual) => {
  const actual = await importActual<typeof import("../src/env")>();
  return { ...actual, createEnvironment: vi.fn(actual.createEnvironment) };
});
vi.mock("../src/measure", async (importActual) => {
  const actual = await importActual<typeof import("../src/measure")>();
  return { ...actual, createRectCache: vi.fn(actual.createRectCache) };
});

describe("per-document services", () => {
  afterEach(() => {
    vi.mocked(createEnvironment).mockClear();
    vi.mocked(createRectCache).mockClear();
  });

  it("builds the frame loop without building the environment or rect cache", () => {
    const doc = document.implementation.createHTMLDocument("frame-only");
    const frame = frameLoopOf(doc);
    expect(frameLoopOf(doc)).toBe(frame);
    expect(getDocumentRuntime(doc).frame).toBe(frame);
    expect(createEnvironment).not.toHaveBeenCalled();
    expect(createRectCache).not.toHaveBeenCalled();
    disposeDocumentRuntime(doc);
  });

  it("creates each service once per document on first access", () => {
    const doc = document.implementation.createHTMLDocument("lazy");
    const other = document.implementation.createHTMLDocument("other");

    const env = environmentOf(doc);
    expect(createEnvironment).toHaveBeenCalledTimes(1);
    expect(createRectCache).not.toHaveBeenCalled();
    expect(environmentOf(doc)).toBe(env);
    expect(getDocumentRuntime(doc).env).toBe(env);
    expect(environmentOf(other)).not.toBe(env);

    const rects = getDocumentRuntime(doc).rects;
    expect(createRectCache).toHaveBeenCalledTimes(1);
    expect(rectCacheOf(doc)).toBe(rects);
    expect(createEnvironment).toHaveBeenCalledTimes(2);

    disposeDocumentRuntime(doc);
    disposeDocumentRuntime(other);
  });

  it("disposes created services and rebuilds them on the next access", () => {
    const doc = document.implementation.createHTMLDocument("dispose");
    const frame = frameLoopOf(doc);
    const runtime = getDocumentRuntime(doc);
    const disposeFrame = vi.spyOn(frame, "dispose");

    disposeDocumentRuntime(doc);

    expect(disposeFrame).toHaveBeenCalledTimes(1);
    expect(createEnvironment).not.toHaveBeenCalled();
    expect(frameLoopOf(doc)).not.toBe(frame);
    expect(getDocumentRuntime(doc)).not.toBe(runtime);
    disposeDocumentRuntime(doc);
  });
});

describe("document-runtime edge cases", () => {
  afterEach(() => {
    getDocumentRuntime(document).dispose();
  });

  it("isolates DocumentRuntime instances per document and recreates after dispose", () => {
    const docA = document.implementation.createHTMLDocument("a");
    const docB = document.implementation.createHTMLDocument("b");

    const rtA1 = getDocumentRuntime(docA);
    const rtA2 = getDocumentRuntime(docA);
    const rtB = getDocumentRuntime(docB);

    expect(rtA1).toBe(rtA2);
    expect(rtA1).not.toBe(rtB);
    expect(rtA1.doc).toBe(docA);
    expect(rtB.doc).toBe(docB);

    rtA1.dispose();
    const rtA3 = getDocumentRuntime(docA);
    expect(rtA3).not.toBe(rtA1);
    rtA3.dispose();
    rtB.dispose();
  });

  it("stops invoking remaining scheduler callbacks after frame loop dispose()", () => {
    const loop = createFrameLoop(document);
    const calls: string[] = [];

    vi.useFakeTimers();
    try {
      const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
        return window.setTimeout(() => cb(16), 16);
      });
      loop.scheduler.request(() => {
        calls.push("first");
        loop.dispose();
      });
      loop.scheduler.request(() => {
        calls.push("second");
      });
      vi.advanceTimersByTime(16);
      expect(calls).toEqual(["first"]);
      raf.mockRestore();
    } finally {
      vi.useRealTimers();
      loop.dispose();
    }
  });

  it("invalidates RectCache by epoch and snapshots onChange listeners", () => {
    const cache = createRectCache(document);
    const el = document.createElement("div");
    let width = 100;
    el.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width, height: 20, top: 0, right: width, bottom: 20, left: 0, toJSON: () => ({}) }) as DOMRect;

    expect(cache.read(el).width).toBe(100);
    width = 200;
    // Cached until invalidated.
    expect(cache.read(el).width).toBe(100);
    cache.invalidate();
    expect(cache.read(el).width).toBe(200);

    const seen: string[] = [];
    let unsubSecond: (() => void) | undefined;
    const unsubFirst = cache.onChange(() => {
      seen.push("first");
      unsubFirst();
    });
    unsubSecond = cache.onChange(() => {
      seen.push("second");
    });

    cache.invalidate();
    expect(seen).toEqual(["first", "second"]);
    unsubSecond();
    cache.dispose();
  });

  it("snapshots Environment reduced-motion listeners when one unsubscribes during notify", () => {
    let changeHandler: ((event: { matches: boolean }) => void) | undefined;
    const fakeWin = {
      innerWidth: 800,
      innerHeight: 600,
      devicePixelRatio: 1,
      matchMedia: () => ({
        media: "(prefers-reduced-motion: reduce)",
        matches: false,
        addEventListener: (_type: string, fn: (e: { matches: boolean }) => void) => {
          changeHandler = fn;
        },
        removeEventListener: () => {},
      }),
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as Window;

    const env = createEnvironment(fakeWin);
    const seen: boolean[] = [];
    const unsubA = env.onReducedMotionChange((reduced) => {
      seen.push(reduced);
      unsubA();
    });
    const unsubB = env.onReducedMotionChange((reduced) => {
      seen.push(reduced);
    });

    changeHandler?.({ matches: true });
    expect(seen).toEqual([true, true]);
    unsubB();
    env.dispose();
  });
});
