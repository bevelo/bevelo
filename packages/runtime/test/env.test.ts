import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createEnvironment } from "../src/env";
import type { Environment } from "../src/types";

/** The one listener shape both media-query APIs use. */
type MediaListener = (event: { readonly matches: boolean }) => void;

interface FakeMediaQueryList {
  readonly media: string;
  matches: boolean;
  addListener(listener: MediaListener): void;
  removeListener(listener: MediaListener): void;
  // Absent on the deprecated addListener shape: this is exactly what the fallback detects.
  addEventListener?: (type: string, listener: MediaListener) => void;
  removeEventListener?: (type: string, listener: MediaListener) => void;
}

interface FakeWindow {
  innerWidth: number;
  innerHeight: number;
  devicePixelRatio: number | undefined;
  matchMedia?: (query: string) => FakeMediaQueryList;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

interface FakeWindowOptions {
  readonly width?: number;
  readonly height?: number;
  readonly dpr?: number;
  readonly matches?: boolean;
  /** Models Safari < 14: only the deprecated addListener/removeListener pair. */
  readonly legacyMedia?: boolean;
  /** Models a worker or an embedded webview: no matchMedia at all. */
  readonly withMedia?: boolean;
}

/** The fake plus the controls a test drives it with. */
interface FakeWindowHandle {
  readonly window: FakeWindow;
  /** How many times the environment asked for a media query. */
  matchMediaCalls(): number;
  /** How many listeners are attached to a window event, e.g. "resize". */
  listenerCount(type: string): number;
  /** Flips the preference and fires the media query's change event. */
  setMatches(matches: boolean): void;
  resize(): void;
}

/**
 * A window whose media query, size and ratio a test can drive. jsdom has no
 * matchMedia, and the environment reads globals as inputs, so the fake is the
 * seam — the module under test never sees a test hook.
 */
function createFakeWindow(options: FakeWindowOptions = {}): FakeWindowHandle {
  const changeListeners = new Set<MediaListener>();
  const legacyListeners = new Set<MediaListener>();
  const windowListeners = new Map<string, Set<() => void>>();
  let matchMediaCalls = 0;

  const media: FakeMediaQueryList = {
    media: "(prefers-reduced-motion: reduce)",
    matches: options.matches ?? false,
    addListener: (listener: MediaListener): void => {
      legacyListeners.add(listener);
    },
    removeListener: (listener: MediaListener): void => {
      legacyListeners.delete(listener);
    },
  };
  if (options.legacyMedia !== true) {
    media.addEventListener = (type: string, listener: MediaListener): void => {
      if (type === "change") changeListeners.add(listener);
    };
    media.removeEventListener = (type: string, listener: MediaListener): void => {
      if (type === "change") changeListeners.delete(listener);
    };
  }

  const win: FakeWindow = {
    innerWidth: options.width ?? 1024,
    innerHeight: options.height ?? 768,
    devicePixelRatio: options.dpr,
    addEventListener: (type: string, listener: () => void): void => {
      const set = windowListeners.get(type) ?? new Set<() => void>();
      set.add(listener);
      windowListeners.set(type, set);
    },
    removeEventListener: (type: string, listener: () => void): void => {
      windowListeners.get(type)?.delete(listener);
    },
  };
  if (options.withMedia !== false) {
    win.matchMedia = (): FakeMediaQueryList => {
      matchMediaCalls += 1;
      return media;
    };
  }

  return {
    window: win,
    matchMediaCalls: (): number => matchMediaCalls,
    listenerCount: (type: string): number => windowListeners.get(type)?.size ?? 0,
    setMatches(matches: boolean): void {
      media.matches = matches;
      const event = { matches };
      // Whichever pair the fake exposes is the pair the environment subscribed
      // with, so notifying both sets proves the right one was used.
      for (const listener of [...changeListeners, ...legacyListeners]) listener(event);
    },
    resize(): void {
      for (const listener of Array.from((windowListeners.get("resize") ?? []))) listener();
    },
  };
}

const environments: Environment[] = [];

function environment(fake: FakeWindowHandle): Environment {
  const created = createEnvironment(fake.window as unknown as Window);
  environments.push(created);
  return created;
}

afterEach(() => {
  for (const created of environments.splice(0)) created.dispose();
  vi.unstubAllGlobals();
});

describe("createEnvironment", () => {
  it("answers reduced motion from the media query", () => {
    const fake = createFakeWindow({ matches: true });
    const env = environment(fake);
    expect(env.reducedMotion()).toBe(true);
    fake.setMatches(false);
    expect(env.reducedMotion()).toBe(false);
  });

  it("opens one media query and notifies every subscriber from one change", () => {
    const fake = createFakeWindow();
    const env = environment(fake);
    const first = vi.fn();
    const second = vi.fn();
    env.onReducedMotionChange(first);
    env.onReducedMotionChange(second);
    expect(fake.matchMediaCalls()).toBe(1);
    fake.setMatches(true);
    expect(first).toHaveBeenCalledWith(true);
    expect(second).toHaveBeenCalledWith(true);
  });

  it("stops notifying an unsubscribed listener and keeps the others", () => {
    const fake = createFakeWindow();
    const env = environment(fake);
    const first = vi.fn();
    const second = vi.fn();
    const unsubscribe = env.onReducedMotionChange(first);
    env.onReducedMotionChange(second);
    unsubscribe();
    fake.setMatches(true);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(true);
  });

  it("falls back to addListener when the media query has no addEventListener", () => {
    const fake = createFakeWindow({ legacyMedia: true });
    const env = environment(fake);
    const listener = vi.fn();
    env.onReducedMotionChange(listener);
    fake.setMatches(true);
    expect(listener).toHaveBeenCalledWith(true);
    env.dispose();
    fake.setMatches(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("reports no preference when the window has no matchMedia", () => {
    const fake = createFakeWindow({ withMedia: false });
    const env = environment(fake);
    expect(env.reducedMotion()).toBe(false);
    expect(() => env.dispose()).not.toThrow();
  });

  it("caches the viewport and refreshes it on resize", () => {
    const fake = createFakeWindow({ width: 1280, height: 720 });
    const env = environment(fake);
    expect(env.viewport()).toEqual({ width: 1280, height: 720 });
    fake.window.innerWidth = 640;
    fake.window.innerHeight = 360;
    expect(env.viewport()).toEqual({ width: 1280, height: 720 });
    fake.resize();
    expect(env.viewport()).toEqual({ width: 640, height: 360 });
  });

  it("reads the device pixel ratio and falls back to 1 when it is unusable", () => {
    expect(environment(createFakeWindow({ dpr: 2 })).dpr()).toBe(2);
    expect(environment(createFakeWindow({ dpr: 1.5 })).dpr()).toBe(1.5);
    expect(environment(createFakeWindow({ dpr: 0 })).dpr()).toBe(1);
    expect(environment(createFakeWindow()).dpr()).toBe(1);
  });

  it("removes its media and resize listeners on dispose", () => {
    const fake = createFakeWindow({ width: 800, height: 600 });
    const env = environment(fake);
    const listener = vi.fn();
    env.onReducedMotionChange(listener);
    expect(env.viewport()).toEqual({ width: 800, height: 600 });
    expect(fake.listenerCount("resize")).toBe(1);
    env.dispose();
    expect(fake.listenerCount("resize")).toBe(0);
    fake.window.innerWidth = 100;
    fake.resize();
    expect(env.viewport()).toEqual({ width: 800, height: 600 });
    fake.setMatches(true);
    expect(listener).not.toHaveBeenCalled();
  });

  it("is inert after dispose, including for a listener that subscribes late", () => {
    const fake = createFakeWindow();
    const env = environment(fake);
    env.dispose();
    const listener = vi.fn();
    const unsubscribe = env.onReducedMotionChange(listener);
    fake.setMatches(true);
    expect(listener).not.toHaveBeenCalled();
    expect(() => unsubscribe()).not.toThrow();
  });

  it("has the SSR shape with no window at all", () => {
    expect((globalThis as { window?: unknown }).window).toBeUndefined();
    const env = createEnvironment();
    expect(env.reducedMotion()).toBe(false);
    expect(env.viewport()).toEqual({ width: 0, height: 0 });
    expect(env.dpr()).toBe(1);
    const unsubscribe = env.onReducedMotionChange(() => {
      throw new Error("a server environment must never notify");
    });
    expect(() => unsubscribe()).not.toThrow();
    expect(() => env.dispose()).not.toThrow();
  });
});
