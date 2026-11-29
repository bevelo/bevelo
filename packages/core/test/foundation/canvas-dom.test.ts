import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  applyCanvasSizing,
  bindCanvasResize,
  canvasSizing,
  readCanvasCssSize,
  readDevicePixelRatio,
  syncCanvasSizing,
} from "../../src/foundation/canvas";

/** A window property this suite overrode, put back after the test. jsdom's own
 * properties live on the prototype, so deleting the own one restores them. */
function override(target: object, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, configurable: true, writable: true });
}

function restore(target: object, key: string): void {
  delete (target as Record<string, unknown>)[key];
}

function stubSize(element: Element, width: number, height: number): void {
  override(element, "getBoundingClientRect", () => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    toJSON: () => ({}),
  }));
}

interface FakeObserver {
  readonly observe: (target: Element) => void;
  readonly disconnect: () => void;
  readonly fire: () => void;
  readonly disconnected: () => boolean;
}

/** Installs a ResizeObserver on the window that only fires when the test says. */
function installObserver(): FakeObserver[] {
  const observers: FakeObserver[] = [];
  class FakeResizeObserver implements FakeObserver {
    private readonly callback: () => void;
    private target: Element | undefined;
    private stopped = false;
    constructor(callback: () => void) {
      this.callback = callback;
      observers.push(this);
    }
    observe(target: Element): void {
      this.target = target;
    }
    disconnect(): void {
      this.stopped = true;
    }
    fire(): void {
      this.callback();
    }
    disconnected(): boolean {
      return this.stopped && this.target !== undefined;
    }
  }
  override(window, "ResizeObserver", FakeResizeObserver);
  return observers;
}

afterEach(() => {
  document.body.innerHTML = "";
  restore(window, "devicePixelRatio");
  restore(window, "matchMedia");
  restore(window, "ResizeObserver");
});

describe("readCanvasCssSize", () => {
  it("reads the painted size, including a fractional one", () => {
    const element = document.createElement("div");
    stubSize(element, 300.5, 150.25);
    expect(readCanvasCssSize(element)).toEqual({ width: 300.5, height: 150.25 });
  });

  it("reads a hidden element as nothing to paint", () => {
    const element = document.createElement("div");
    expect(readCanvasCssSize(element)).toEqual({ width: 0, height: 0 });
  });

  it("reads an unusable measurement as zero rather than propagating it", () => {
    const element = document.createElement("div");
    stubSize(element, Number.NaN, -10);
    expect(readCanvasCssSize(element)).toEqual({ width: 0, height: 0 });
  });
});

describe("readDevicePixelRatio", () => {
  it("reads the window's ratio", () => {
    override(window, "devicePixelRatio", 2);
    expect(readDevicePixelRatio(window)).toBe(2);
  });

  it("reads a print-time or broken ratio as 1", () => {
    override(window, "devicePixelRatio", 0);
    expect(readDevicePixelRatio(window)).toBe(1);
    override(window, "devicePixelRatio", Number.NaN);
    expect(readDevicePixelRatio(window)).toBe(1);
  });
});

describe("applyCanvasSizing", () => {
  it("writes the backing store and reports the write", () => {
    const canvas = document.createElement("canvas");
    expect(applyCanvasSizing(canvas, canvasSizing({ width: 800, height: 600 }, 2))).toBe(true);
    expect(canvas.width).toBe(1600);
    expect(canvas.height).toBe(1200);
  });

  it("does not clear a canvas that already has the size", () => {
    const canvas = document.createElement("canvas");
    const sizing = canvasSizing({ width: 800, height: 600 }, 2);
    applyCanvasSizing(canvas, sizing);
    expect(applyCanvasSizing(canvas, sizing)).toBe(false);
  });

  it("clears a canvas whose surface collapsed", () => {
    const canvas = document.createElement("canvas");
    expect(applyCanvasSizing(canvas, canvasSizing({ width: 0, height: 0 }, 2))).toBe(true);
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });
});

describe("syncCanvasSizing", () => {
  it("measures the canvas and brings the backing store in line", () => {
    const canvas = document.createElement("canvas");
    stubSize(canvas, 400, 300);
    override(window, "devicePixelRatio", 2);
    const sync = syncCanvasSizing(canvas, window);
    expect(sync.sizing.backing).toEqual({ width: 800, height: 600 });
    expect(sync.resized).toBe(true);
    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(600);
  });

  it("reports no write on a second pass", () => {
    const canvas = document.createElement("canvas");
    stubSize(canvas, 400, 300);
    syncCanvasSizing(canvas, window);
    expect(syncCanvasSizing(canvas, window).resized).toBe(false);
  });
});

describe("bindCanvasResize", () => {
  it("says nothing while binding", () => {
    installObserver();
    const canvas = document.createElement("canvas");
    stubSize(canvas, 100, 100);
    const seen: number[] = [];
    const stop = bindCanvasResize(canvas, window, (sizing) => seen.push(sizing.backing.width));
    expect(seen).toEqual([]);
    stop();
  });

  it("reports a changed size once, and not again for the same size", () => {
    const observers = installObserver();
    const canvas = document.createElement("canvas");
    stubSize(canvas, 100, 100);
    override(window, "devicePixelRatio", 2);
    const seen: number[] = [];
    const stop = bindCanvasResize(canvas, window, (sizing) => seen.push(sizing.backing.width));
    stubSize(canvas, 150, 100);
    observers[0]?.fire();
    expect(seen).toEqual([300]);
    observers[0]?.fire();
    expect(seen).toEqual([300]);
    stop();
  });

  it("reports a device pixel ratio change, through the resolution query", () => {
    installObserver();
    const listeners: Array<() => void> = [];
    override(window, "matchMedia", () => ({
      matches: true,
      addEventListener: (type: string, listener: () => void) => {
        if (type === "change") {
          listeners.push(listener);
        }
      },
      removeEventListener: (_type: string, listener: () => void) => {
        const index = listeners.indexOf(listener);
        if (index >= 0) {
          listeners.splice(index, 1);
        }
      },
    }));
    const canvas = document.createElement("canvas");
    stubSize(canvas, 100, 100);
    const seen: number[] = [];
    const stop = bindCanvasResize(canvas, window, (sizing) => seen.push(sizing.dpr));
    override(window, "devicePixelRatio", 3);
    listeners[0]?.();
    expect(seen).toEqual([3]);
    stop();
    expect(listeners).toHaveLength(0);
  });

  it("follows a ratio change through an old MediaQueryList's addListener", () => {
    installObserver();
    const listeners: Array<() => void> = [];
    override(window, "matchMedia", () => ({
      matches: true,
      addListener: (listener: () => void) => {
        listeners.push(listener);
      },
      removeListener: (listener: () => void) => {
        const index = listeners.indexOf(listener);
        if (index >= 0) {
          listeners.splice(index, 1);
        }
      },
    }));
    const canvas = document.createElement("canvas");
    stubSize(canvas, 100, 100);
    const seen: number[] = [];
    const stop = bindCanvasResize(canvas, window, (sizing) => seen.push(sizing.dpr));
    override(window, "devicePixelRatio", 2);
    listeners[0]?.();
    expect(seen).toEqual([2]);
    stop();
    expect(listeners).toHaveLength(0);
  });

  it("stays usable when the media query cannot be listened to at all", () => {
    installObserver();
    override(window, "matchMedia", () => ({ matches: true }));
    const canvas = document.createElement("canvas");
    stubSize(canvas, 100, 100);
    const seen: number[] = [];
    const stop = bindCanvasResize(canvas, window, (sizing) => seen.push(sizing.dpr));
    stubSize(canvas, 200, 100);
    override(window, "devicePixelRatio", 2);
    window.dispatchEvent(new Event("resize"));
    // The observer is installed, so the resize event is not the watched path;
    // the point is that binding and cleaning up never throw.
    stop();
    expect(seen).toEqual([]);
  });

  it("falls back to the window's resize event without an observer", () => {
    const canvas = document.createElement("canvas");
    stubSize(canvas, 100, 100);
    const seen: number[] = [];
    const stop = bindCanvasResize(canvas, window, (sizing) => seen.push(sizing.backing.width));
    stubSize(canvas, 250, 100);
    window.dispatchEvent(new Event("resize"));
    expect(seen).toEqual([250]);
    stop();
    window.dispatchEvent(new Event("resize"));
    expect(seen).toEqual([250]);
  });

  it("stops watching when the cleanup runs", () => {
    const observers = installObserver();
    const canvas = document.createElement("canvas");
    stubSize(canvas, 100, 100);
    const stop = bindCanvasResize(canvas, window, () => undefined);
    stop();
    expect(observers[0]?.disconnected()).toBe(true);
  });
});