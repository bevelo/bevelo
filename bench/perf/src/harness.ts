// The page side of the benchmark: what every fixture publishes and what the driver
// (run.mjs, over Playwright) calls through `window.__bench`. Nothing here runs during a
// timed region except the frame recorder and the pre-paint sampler, which cost the same
// for every library.

/** A fixture renders into `root` and returns the actions the driver may call. */
export type Fixture = (root: HTMLElement, params: URLSearchParams) => FixtureActions;
export type FixtureActions = Record<string, (arg?: unknown) => void>;

interface LongTask {
  readonly start: number;
  readonly duration: number;
}

interface Recording {
  start: number;
  frames: number[];
  longTasks: LongTask[];
}

const longTasks: LongTask[] = [];
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) longTasks.push({ start: entry.startTime, duration: entry.duration });
}).observe({ type: "longtask", buffered: true });

let state: unknown = null;
let committed = -1;
let recording: Recording | null = null;

function recordFrames(time: number): void {
  if (recording === null) return;
  recording.frames.push(time);
  requestAnimationFrame(recordFrames);
}

const nextFrame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve));

/** Resolves in a task queued now; called right after a rAF, that task runs after the frame paints. */
function afterPaint(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(0);
  });
}

/**
 * Fires `sample` once per frame after style and layout and before paint: a ResizeObserver on
 * an element the rAF callback resizes is delivered in exactly that step, so reading rects
 * there forces no extra layout and sees what the frame paints.
 */
function prePaint(sample: () => void): () => void {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;left:0;top:0;height:1px;pointer-events:none;visibility:hidden";
  document.body.append(probe);
  let width = 1;
  let live = true;
  const observer = new ResizeObserver(() => {
    if (live) sample();
  });
  observer.observe(probe);
  const tick = (): void => {
    if (!live) return;
    width = width === 1 ? 2 : 1;
    probe.style.width = `${width}px`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return () => {
    live = false;
    observer.disconnect();
    probe.remove();
  };
}

/** Pixels of the scroller's box that no `[data-row]` element covers. */
function blankIn(scroller: Element): { blank: number; rows: number } {
  const view = scroller.getBoundingClientRect();
  const spans: [number, number][] = [];
  for (const row of scroller.querySelectorAll("[data-row]")) {
    const box = row.getBoundingClientRect();
    if (box.bottom > view.top && box.top < view.bottom) spans.push([Math.max(box.top, view.top), Math.min(box.bottom, view.bottom)]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let end = view.top;
  for (const [from, to] of spans) {
    if (to <= end) continue;
    covered += to - Math.max(from, end);
    end = to;
  }
  return { blank: Math.max(0, view.height - covered), rows: spans.length };
}

const bench = {
  actions: {} as FixtureActions,
  mountMs: -1,
  /** The app state a fixture last published, for the driver to verify the work happened. */
  state: (): unknown => state,
  publish(next: unknown): void {
    state = next;
  },
  /** A fixture calls this from its first layout effect. */
  commit(): void {
    if (committed < 0) committed = performance.now();
  },
  begin(): void {
    recording = { start: performance.now(), frames: [], longTasks: [] };
    requestAnimationFrame(recordFrames);
  },
  /** Frame intervals and long tasks since `begin`. */
  end(): { frames: number[]; longTasks: LongTask[]; ms: number } {
    const done = recording;
    recording = null;
    if (done === null) throw new Error("end() without begin()");
    const frames = done.frames.slice(1).map((time, i) => time - done.frames[i]!);
    return { frames, longTasks: longTasks.filter((task) => task.start >= done.start), ms: performance.now() - done.start };
  },
  frame: nextFrame,
  /**
   * Resolves once the page is quiet: no running animation and no DOM mutation for two
   * frames. Returns the ms from `since` to the first quiet frame.
   */
  async settle(since: number, timeout = 5000): Promise<number> {
    let mutated = true;
    const observer = new MutationObserver(() => (mutated = true));
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    let quietSince = -1;
    try {
      for (;;) {
        const now = await nextFrame();
        const running = document.getAnimations().some((animation) => animation.playState === "running");
        if (mutated || running) {
          quietSince = -1;
          mutated = false;
        } else if (quietSince < 0) {
          quietSince = now;
        } else {
          return quietSince - since;
        }
        if (now - since > timeout) throw new Error(`not settled after ${timeout} ms`);
      }
    } finally {
      observer.disconnect();
    }
  },
  /** The time of the last pointerup or keyup, for settle(). */
  lastRelease: 0,
  /**
   * Scrolls `selector` by `step` px per frame for `frames` frames, sampling the blank area
   * before each paint. Resolves with per-frame blank px and rendered rows.
   */
  async fling(selector: string, step: number, frames: number): Promise<{ blank: number[]; rows: number[]; top: number }> {
    const scroller = document.querySelector(selector)!;
    const blank: number[] = [];
    const rows: number[] = [];
    const stop = prePaint(() => {
      const sample = blankIn(scroller);
      blank.push(sample.blank);
      rows.push(sample.rows);
    });
    // The offset changes in a task after paint, the way user input lands between frames, so
    // the scroll event runs before the next frame's rAF callbacks for every library.
    for (let i = 0; i < frames; i += 1) {
      await nextFrame();
      await afterPaint();
      scroller.scrollTop += step;
    }
    await nextFrame();
    stop();
    return { blank: blank.slice(1), rows: rows.slice(1), top: scroller.scrollTop };
  },
  /**
   * Runs `action`, then follows the row `[data-row="key"]` for `frames` frames before each
   * paint. Resolves with its viewport top before and per frame after (null when unmounted).
   */
  async track(key: string, action: () => void, frames: number): Promise<{ before: number; after: (number | null)[] }> {
    const find = (): Element | null => document.querySelector(`[data-row="${CSS.escape(key)}"]`);
    const before = find()!.getBoundingClientRect().top;
    const after: (number | null)[] = [];
    const stop = prePaint(() => after.push(find()?.getBoundingClientRect().top ?? null));
    action();
    for (let i = 0; i < frames; i += 1) await nextFrame();
    stop();
    return { before, after };
  },
  /**
   * A fixed workload of script, style and layout, in ms: the yardstick `check:perf` divides
   * browser metrics by, so a faster or slower machine moves both sides of the ratio.
   */
  calibrate(): number {
    const host = document.createElement("div");
    document.body.append(host);
    const t0 = performance.now();
    let sink = 0;
    for (let round = 0; round < 4; round += 1) {
      const numbers = Array.from({ length: 20000 }, (_, i) => (i * 7919) % 10007);
      numbers.sort((a, b) => a - b);
      sink += numbers[round]!;
      host.replaceChildren(...Array.from({ length: 500 }, (_, i) => Object.assign(document.createElement("div"), { textContent: `row ${i}` })));
      for (let i = 0; i < 20; i += 1) {
        host.style.width = `${300 + i + round}px`;
        sink += host.offsetHeight;
      }
    }
    const ms = performance.now() - t0;
    host.remove();
    if (sink < 0) throw new Error("unreachable");
    return ms;
  },
  /** The key of the first `[data-row]` whose top is at or below the scroller's top. */
  firstVisible(selector: string): string | null {
    const top = document.querySelector(selector)!.getBoundingClientRect().top;
    let best: Element | null = null;
    let bestTop = Infinity;
    for (const row of document.querySelectorAll("[data-row]")) {
      const at = row.getBoundingClientRect().top;
      if (at >= top - 0.5 && at < bestTop) {
        best = row;
        bestTop = at;
      }
    }
    return best?.getAttribute("data-row") ?? null;
  },
};

addEventListener("pointerup", () => (bench.lastRelease = performance.now()), { capture: true });
addEventListener("keyup", () => (bench.lastRelease = performance.now()), { capture: true });

declare global {
  interface Window {
    __bench: typeof bench & { ready: Promise<number>; committedAt: () => number };
  }
}

/** Mounts `fixture` and resolves with the ms from the mount call to the first frame after its first commit. */
export function start(fixture: Fixture, params: URLSearchParams): Promise<number> {
  const root = document.getElementById("root")!;
  const t0 = performance.now();
  bench.actions = fixture(root, params);
  const ready = (async () => {
    while (committed < 0) await nextFrame();
    await nextFrame();
    bench.mountMs = performance.now() - t0;
    return bench.mountMs;
  })();
  window.__bench = Object.assign(bench, { ready, committedAt: () => committed });
  return ready;
}

export { bench };
