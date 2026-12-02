/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createEnvironment, createManualFrameLoop, createRectCache } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { resetProcessFrameLoop } from "../src/live/frame";
import { createInView, createScrollSource } from "../src/live/scroll";
import type { InView, ScrollAxis, ScrollSource, ScrollState } from "../src/live/scroll";
import { createStage } from "../src/live/stage";

// jsdom 26 is exactly the right environment for this module, and for two documented reasons.
//
// It ships no IntersectionObserver (checked: typeof window.IntersectionObserver is
// "undefined"), so the per-frame fallback runs here under its real condition rather than
// against a simulation of it; the observer suite installs a controllable fake instead.
//
// It has no layout and no scrolling: scrollTop, scrollHeight and clientHeight are 0 for
// every element. Replacing them with counting accessors is not a workaround, it is the
// measurement this suite is about — "read once per frame, not once per event" is a number.

/** jsdom reports an empty box for everything; a test that needs a rect stubs one. */
interface RectBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function rectOf(box: RectBox): DOMRect {
  const rect = {
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    top: box.y,
    left: box.x,
    right: box.x + box.width,
    bottom: box.y + box.height,
  };
  return { ...rect, toJSON: () => rect } as DOMRect;
}

/** An element whose rect can be moved, and how many times it has been measured. */
function probeRect(element: HTMLElement): { set(box: RectBox): void; calls(): number } {
  let box: RectBox = { x: 0, y: 0, width: 0, height: 0 };
  let calls = 0;
  element.getBoundingClientRect = (): DOMRect => {
    calls += 1;
    return rectOf(box);
  };
  return {
    set(next: RectBox): void {
      box = next;
    },
    calls: (): number => calls,
  };
}

type PositionName = "scrollTop" | "scrollLeft";
type MetricName = "scrollHeight" | "clientHeight" | "scrollWidth" | "clientWidth";

/**
 * Stubs the four numbers jsdom does not have — scrollTop/scrollLeft and the two metric pairs
 * — as counting accessors, so a test can assert both the value and how often the module
 * asked layout for it.
 */
interface ScrollProbe {
  setPosition(next: Partial<Record<PositionName, number>>): void;
  setMetrics(next: Partial<Record<MetricName, number>>): void;
  readCount(name: PositionName | MetricName): number;
  reset(): void;
}

function probeScroll(target: Element): ScrollProbe {
  const position: Record<PositionName, number> = { scrollTop: 0, scrollLeft: 0 };
  const metrics: Record<MetricName, number> = {
    scrollHeight: 0,
    clientHeight: 0,
    scrollWidth: 0,
    clientWidth: 0,
  };
  const reads = new Map<string, number>();
  const count = (name: string): void => {
    reads.set(name, (reads.get(name) ?? 0) + 1);
  };
  for (const name of ["scrollTop", "scrollLeft"] as const) {
    Object.defineProperty(target, name, {
      configurable: true,
      get: () => {
        count(name);
        return position[name];
      },
    });
  }
  for (const name of ["scrollHeight", "clientHeight", "scrollWidth", "clientWidth"] as const) {
    Object.defineProperty(target, name, {
      configurable: true,
      get: () => {
        count(name);
        return metrics[name];
      },
    });
  }
  return {
    setPosition(next: Partial<Record<PositionName, number>>): void {
      Object.assign(position, next);
    },
    setMetrics(next: Partial<Record<MetricName, number>>): void {
      Object.assign(metrics, next);
    },
    readCount: (name: PositionName | MetricName): number => reads.get(name) ?? 0,
    reset(): void {
      reads.clear();
    },
  };
}

function createElement(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

/** One scroll event and the frame it earns — the cadence a host doesn't control. */
function scrollFrame(loop: ManualFrameLoop, target: EventTarget, probe: ScrollProbe, position: Partial<Record<PositionName, number>>): void {
  probe.setPosition(position);
  target.dispatchEvent(new Event("scroll"));
  loop.advance(16);
}

/** A controllable IntersectionObserver: the fake every observer test drives. */
class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];

  readonly targets: Element[] = [];
  disconnected = false;

  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit | undefined,
  ) {
    FakeIntersectionObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.targets.push(target);
  }

  unobserve(target: Element): void {
    const index = this.targets.indexOf(target);
    if (index >= 0) this.targets.splice(index, 1);
  }

  disconnect(): void {
    this.disconnected = true;
    this.targets.length = 0;
  }

  /** Delivers one batch of entries the way the browser would, asynchronously in reality. */
  fire(entries: readonly { readonly isIntersecting: boolean }[]): void {
    this.callback(
      entries as unknown as IntersectionObserverEntry[],
      this as unknown as IntersectionObserver,
    );
  }
}

function installObserver(): FakeIntersectionObserver[] {
  FakeIntersectionObserver.instances = [];
  Object.defineProperty(window, "IntersectionObserver", {
    configurable: true,
    value: FakeIntersectionObserver,
  });
  return FakeIntersectionObserver.instances;
}

function uninstallObserver(): void {
  delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
}

/** The one observer a source must have created; a missing one is the bug, so it throws. */
function firstObserver(instances: readonly FakeIntersectionObserver[]): FakeIntersectionObserver {
  const instance = instances[0];
  if (instance === undefined) {
    throw new Error("expected the source to create one IntersectionObserver, created none");
  }
  return instance;
}

afterEach(() => {
  uninstallObserver();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("createScrollSource", () => {
  it("samples once per frame in the read pass, then lets the loop go quiet", () => {
    const container = createElement();
    const probe = probeScroll(container);
    probe.setMetrics({ scrollHeight: 1000, clientHeight: 200 });
    const loop = createManualFrameLoop();
    const scroll = createScrollSource({ frame: loop, container });

    // Registering the job asks for one frame; drain the creation frame and the metrics
    // read it earned.
    loop.advance(32);
    probe.reset();

    probe.setPosition({ scrollTop: 120 });
    // Three events, no frame: the handler must not read layout, and the frame must read once.
    container.dispatchEvent(new Event("scroll"));
    container.dispatchEvent(new Event("scroll"));
    container.dispatchEvent(new Event("scroll"));
    expect(probe.readCount("scrollTop")).toBe(0);

    loop.advance(16);
    expect(probe.readCount("scrollTop")).toBe(1);
    expect(scroll.y).toBe(120);
    expect(scroll.length).toBe(800);

    // The position changed on that frame, so exactly one successor is owed to prove it
    // has settled.
    loop.advance(16);
    expect(probe.readCount("scrollTop")).toBe(2);

    const frames = loop.stats.frames;
    loop.advance(160);
    expect(loop.stats.frames).toBe(frames);
    expect(probe.readCount("scrollTop")).toBe(2);

    // Reading the value is a field read, never a layout read.
    expect(scroll.y).toBe(120);
    expect(scroll.progress).toBe(0.15);
    expect(probe.readCount("scrollTop")).toBe(2);
  });

  it("measures the scrollable length on the activity frame, never on the frames after it", () => {
    const container = createElement();
    const probe = probeScroll(container);
    probe.setMetrics({ scrollHeight: 1000, clientHeight: 200 });
    const loop = createManualFrameLoop();
    const scroll = createScrollSource({ frame: loop, container });
    loop.advance(32);
    probe.reset();

    // A held loop runs ten frames with nothing happening. The position is still sampled
    // once per frame — that is the point of a frame source — but the metrics pair is not,
    // because a layout read per frame of an unrelated animation is the cost this gating
    // exists to avoid.
    const release = loop.keepAlive();
    loop.advance(160);
    release();
    expect(probe.readCount("scrollTop")).toBe(10);
    expect(probe.readCount("scrollHeight")).toBe(0);
    expect(probe.readCount("clientHeight")).toBe(0);

    // An activity event says the metrics may have changed; the next frame reads them once.
    probe.setMetrics({ scrollHeight: 1400 });
    container.dispatchEvent(new Event("scroll"));
    loop.advance(16);
    expect(probe.readCount("scrollHeight")).toBe(1);
    expect(probe.readCount("clientHeight")).toBe(1);
    expect(scroll.length).toBe(1200);
  });

  it("progress is 0 at the top, 1 at the bottom, and clamps outside both", () => {
    const container = createElement();
    const probe = probeScroll(container);
    probe.setMetrics({ scrollHeight: 1000, clientHeight: 200 });
    const loop = createManualFrameLoop();
    const scroll = createScrollSource({ frame: loop, container });
    loop.advance(32);

    expect(scroll.length).toBe(800);
    expect(scroll.progress).toBe(0);

    const progressAt = (top: number): number => {
      probe.setPosition({ scrollTop: top });
      container.dispatchEvent(new Event("scroll"));
      loop.advance(32);
      return scroll.progress;
    };

    expect(progressAt(200)).toBe(0.25);
    expect(progressAt(400)).toBe(0.5);
    expect(progressAt(800)).toBe(1);
    // An overscroll past the end and a rubber-band bounce above the top are both real
    // positions; a progress bar must not read past its ends for either.
    expect(progressAt(900)).toBe(1);
    expect(progressAt(-40)).toBe(0);
  });

  it("a container and the viewport each report their own metrics", () => {
    const container = createElement();
    const containerProbe = probeScroll(container);
    containerProbe.setMetrics({ scrollHeight: 1000, clientHeight: 200 });
    // jsdom 26 has no document.scrollingElement (it is undefined), so the documented
    // fallback to the document element is what this test drives — which is also the element
    // a standards-mode browser scrolls.
    const viewportProbe = probeScroll(document.documentElement);
    viewportProbe.setMetrics({ scrollHeight: 3000, clientHeight: 600 });

    const loop = createManualFrameLoop();
    const inContainer = createScrollSource({ frame: loop, container, name: "list" });
    const inViewport = createScrollSource({ frame: loop, name: "page" });
    loop.advance(32);

    expect(inContainer.length).toBe(800);
    expect(inViewport.length).toBe(2400);

    scrollFrame(loop, container, containerProbe, { scrollTop: 400 });
    loop.advance(32);
    expect(inContainer.progress).toBe(0.5);
    expect(inViewport.progress).toBe(0);

    scrollFrame(loop, document, viewportProbe, { scrollTop: 1200 });
    loop.advance(32);
    expect(inViewport.progress).toBe(0.5);
    expect(inContainer.progress).toBe(0.5);
  });

  it("the x axis reads the width pair, and both samples both positions with y as the primary", () => {
    const container = createElement();
    const probe = probeScroll(container);
    probe.setMetrics({ scrollHeight: 1000, clientHeight: 200, scrollWidth: 1200, clientWidth: 200 });
    const loop = createManualFrameLoop();
    const horizontal = createScrollSource({ frame: loop, container, axis: "x" });
    const both = createScrollSource({ frame: loop, container, axis: "both" });
    loop.advance(32);

    expect(horizontal.length).toBe(1000);
    expect(both.length).toBe(800);
    // Each source samples its own axes, once each, on the creation frame.
    expect(probe.readCount("scrollTop")).toBe(1);
    expect(probe.readCount("scrollLeft")).toBe(2);

    scrollFrame(loop, container, probe, { scrollLeft: 500, scrollTop: 400 });
    loop.advance(32);

    expect(horizontal.x).toBe(500);
    expect(horizontal.progress).toBe(0.5);
    // An axis a source does not sample stays 0 rather than costing a layout read.
    expect(horizontal.y).toBe(0);
    expect(both.x).toBe(500);
    expect(both.y).toBe(400);
    // "both" still reports one progress: the vertical one, which is what a page means.
    expect(both.progress).toBe(0.5);
  });

  it("reports only when a number changed, one frozen snapshot per change", () => {
    const container = createElement();
    const probe = probeScroll(container);
    probe.setMetrics({ scrollHeight: 1000, clientHeight: 200 });
    const loop = createManualFrameLoop();
    const scroll = createScrollSource({ frame: loop, container });
    loop.advance(32);

    const seen: ScrollState[] = [];
    scroll.subscribe((state) => seen.push(state));
    // Subscribing is not a change: the current answer is already readable.
    expect(seen).toEqual([]);

    const initial = scroll.state;
    expect(Object.isFrozen(initial)).toBe(true);

    scrollFrame(loop, container, probe, { scrollTop: 400 });
    loop.advance(32);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBe(scroll.state);
    expect(scroll.state).not.toBe(initial);

    // The same position again is not a change, even though a frame sampled it.
    container.dispatchEvent(new Event("scroll"));
    loop.advance(32);
    expect(seen).toHaveLength(1);

    // A metric change alone is a change: a lazy list grew, so progress moved although the
    // position did not.
    probe.setMetrics({ scrollHeight: 1200 });
    window.dispatchEvent(new Event("resize"));
    loop.advance(32);
    expect(seen).toHaveLength(2);
    expect(scroll.length).toBe(1000);
    expect(scroll.progress).toBe(0.4);
  });

  it("dispose() removes the listeners and the job, so nothing is sampled or reported", () => {
    const container = createElement();
    const probe = probeScroll(container);
    probe.setMetrics({ scrollHeight: 1000, clientHeight: 200 });
    const loop = createManualFrameLoop();
    const scroll = createScrollSource({ frame: loop, container });
    loop.advance(32);
    probe.reset();
    const seen: ScrollState[] = [];
    scroll.subscribe((state) => seen.push(state));

    scroll.dispose();
    probe.setPosition({ scrollTop: 400 });
    container.dispatchEvent(new Event("scroll"));
    window.dispatchEvent(new Event("resize"));
    const frames = loop.stats.frames;
    loop.advance(160);

    expect(probe.readCount("scrollTop")).toBe(0);
    expect(loop.stats.frames).toBe(frames);
    expect(seen).toEqual([]);
    // The last sample survives teardown, the way a destroyed writer leaves the style alone.
    expect(scroll.y).toBe(0);

    // Teardown order is not a programming error: subscribing afterwards is inert.
    const unsubscribe = scroll.subscribe(() => {});
    expect(() => unsubscribe()).not.toThrow();
  });

  it("a track that reads the position sees this frame's value, not the previous one", () => {
    const element = createElement();
    const container = createElement();
    const probe = probeScroll(container);
    probe.setMetrics({ scrollHeight: 1000, clientHeight: 200 });
    const loop = createManualFrameLoop();
    const scroll = createScrollSource({ frame: loop, container });
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "instant" },
    });
    stage.track({ name: "y", intent: () => scroll.y, role: "transform" });
    loop.advance(32);

    scrollFrame(loop, container, probe, { scrollTop: 120 });

    // The read pass sampled 120 before the compute pass read the intent, so the element is
    // at 120 on the very frame the position arrived in. Writing from the scroll event
    // instead would put it one frame behind, which is the lag a parallax shows.
    expect(scroll.y).toBe(120);
    expect(element.style.transform).toBe("translate3d(0px, 120px, 0px)");
  });

  it("rejects an axis the engine does not have", () => {
    expect(() =>
      createScrollSource({ frame: createManualFrameLoop(), axis: "z" as ScrollAxis }),
    ).toThrow(/unknown axis/);
  });
});

describe("createInView", () => {
  it("reports false then true from the observer, built with the root, margin and amount given", () => {
    const instances = installObserver();
    const element = createElement();
    const root = createElement();
    const inView = createInView(element, {
      margin: "0px 0px -10% 0px",
      amount: 0.5,
      root,
    });

    const observer = firstObserver(instances);
    expect(instances).toHaveLength(1);
    expect(observer.targets).toEqual([element]);
    expect(observer.options?.threshold).toBe(0.5);
    expect(observer.options?.rootMargin).toBe("0px 0px -10% 0px");
    expect(observer.options?.root).toBe(root);

    const seen: boolean[] = [];
    inView.subscribe((value) => seen.push(value));
    expect(inView.inView).toBe(false);

    observer.fire([{ isIntersecting: true }]);
    expect(inView.inView).toBe(true);
    expect(seen).toEqual([true]);

    observer.fire([{ isIntersecting: false }]);
    expect(inView.inView).toBe(false);
    expect(seen).toEqual([true, false]);
  });

  it("once() stops reporting and stops observing after the first visible answer", () => {
    const instances = installObserver();
    const element = createElement();
    const inView = createInView(element, { once: true });
    const observer = firstObserver(instances);
    const seen: boolean[] = [];
    inView.subscribe((value) => seen.push(value));

    // An entry that says "not yet" is not the answer once() is waiting for, so the source
    // keeps observing rather than freezing the element at "never visible".
    observer.fire([{ isIntersecting: false }]);
    expect(seen).toEqual([]);

    observer.fire([{ isIntersecting: true }]);
    expect(seen).toEqual([true]);
    expect(observer.disconnected).toBe(true);

    // The answer is final, and a later entry must not re-report it as a change.
    observer.fire([{ isIntersecting: false }]);
    expect(inView.inView).toBe(true);
    expect(seen).toEqual([true]);
  });

  it("the per-frame fallback reports the same transitions when the document has no observer", () => {
    // jsdom 26 has none: this is the fallback's real condition, not a simulation of it.
    expect(
      (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver,
    ).toBeUndefined();

    const element = createElement();
    const rect = probeRect(element);
    rect.set({ x: 0, y: -80, width: 100, height: 50 });
    const loop = createManualFrameLoop();
    const inView = createInView(element, { frame: loop });
    const seen: boolean[] = [];
    inView.subscribe((value) => seen.push(value));

    // Measured in the read pass, so the mount frame is the first answer — and false is the
    // initial answer, so a still-hidden element reports nothing.
    loop.advance(16);
    expect(inView.inView).toBe(false);
    expect(seen).toEqual([]);

    rect.set({ x: 0, y: 100, width: 100, height: 50 });
    document.dispatchEvent(new Event("scroll"));
    loop.advance(16);
    expect(inView.inView).toBe(true);
    expect(seen).toEqual([true]);

    rect.set({ x: 0, y: 900, width: 100, height: 50 }); // below the 768px viewport
    document.dispatchEvent(new Event("scroll"));
    loop.advance(16);
    expect(inView.inView).toBe(false);
    expect(seen).toEqual([true, false]);

    // The loop is quiet again: the job only earns a frame when the cache was invalidated.
    const frames = loop.stats.frames;
    loop.advance(160);
    expect(loop.stats.frames).toBe(frames);
  });

  it("the fallback honours amount and margin: half an element is not all of it", () => {
    const element = createElement();
    const rect = probeRect(element);
    // 8 of 20px inside the 768px viewport: enough for "any part", not for "all of it".
    rect.set({ x: 0, y: 760, width: 100, height: 20 });
    const loop = createManualFrameLoop();
    const whole = createInView(element, { frame: loop, amount: 1 });
    const anyPart = createInView(element, { frame: loop });

    loop.advance(16);
    expect(whole.inView).toBe(false);
    expect(anyPart.inView).toBe(true);

    // A 20px margin grows the root to 788, which is past the element's 780px bottom.
    const withMargin = createInView(element, { frame: loop, amount: 1, margin: "20px" });
    loop.advance(16);
    expect(withMargin.inView).toBe(true);

    rect.set({ x: 0, y: 100, width: 100, height: 50 });
    document.dispatchEvent(new Event("scroll"));
    loop.advance(16);
    expect(whole.inView).toBe(true);
  });

  it("once() in the fallback stops measuring after the first visible answer", () => {
    const element = createElement();
    const rect = probeRect(element);
    rect.set({ x: 0, y: 100, width: 100, height: 50 });
    const loop = createManualFrameLoop();
    const inView = createInView(element, { frame: loop, once: true });
    const seen: boolean[] = [];
    inView.subscribe((value) => seen.push(value));

    loop.advance(16);
    expect(seen).toEqual([true]);
    const calls = rect.calls();

    // Leaving cannot change a final answer, and the job and listeners are gone: no
    // measurement, no notification, no frames.
    rect.set({ x: 0, y: 900, width: 100, height: 50 });
    document.dispatchEvent(new Event("scroll"));
    const frames = loop.stats.frames;
    loop.advance(160);
    expect(rect.calls()).toBe(calls);
    expect(loop.stats.frames).toBe(frames);
    expect(inView.inView).toBe(true);
    expect(seen).toEqual([true]);
  });

  it("dispose() disconnects the observer and stops reporting", () => {
    const instances = installObserver();
    const element = createElement();
    const inView = createInView(element);
    const observer = firstObserver(instances);
    const seen: boolean[] = [];
    inView.subscribe((value) => seen.push(value));

    inView.dispose();
    expect(observer.disconnected).toBe(true);

    observer.fire([{ isIntersecting: true }]);
    expect(inView.inView).toBe(false);
    expect(seen).toEqual([]);
    expect(() => inView.subscribe(() => {})()).not.toThrow();
  });

  it("dispose() removes the fallback's job and listeners, so nothing is measured again", () => {
    const element = createElement();
    const rect = probeRect(element);
    rect.set({ x: 0, y: 100, width: 100, height: 50 });
    const loop = createManualFrameLoop();
    const inView = createInView(element, { frame: loop });
    loop.advance(16);
    expect(inView.inView).toBe(true);

    inView.dispose();
    const calls = rect.calls();
    rect.set({ x: 0, y: 900, width: 100, height: 50 });
    document.dispatchEvent(new Event("scroll"));
    const frames = loop.stats.frames;
    loop.advance(160);

    expect(rect.calls()).toBe(calls);
    expect(loop.stats.frames).toBe(frames);
    // The last answer survives teardown; the source simply stops updating it.
    expect(inView.inView).toBe(true);
  });

  it("rejects an impossible amount and a margin it cannot parse, at creation", () => {
    const element = createElement();
    expect(() => createInView(element, { amount: 2 })).toThrow(RangeError);
    expect(() => createInView(element, { margin: "wat" })).toThrow(/px or %/);
    expect(() => createInView(element, { margin: "1px 2px 3px 4px 5px" })).toThrow(/four/);
    // Whitespace is a value the parser refuses rather than reading as 0px: a host that built
    // the string from a template and got nothing must hear about it at creation.
    expect(() => createInView(element, { margin: "   " })).toThrow(/is empty/);
  });
});

describe("the scroll metrics' edges", () => {
  it("a scroller with nothing to scroll reports length 0 and progress 0, never a division by zero", () => {
    const container = createElement();
    const probe = probeScroll(container);
    probe.setMetrics({ scrollHeight: 200, clientHeight: 200 });
    const loop = createManualFrameLoop();
    const scroll = createScrollSource({ frame: loop, container });
    loop.advance(32);
    expect(scroll.length).toBe(0);

    // A box with no overflow can still report a position: a restored offset, or a bounce. The
    // fraction of a zero length is answered as 0 rather than as Infinity or NaN.
    probe.setPosition({ scrollTop: 50 });
    container.dispatchEvent(new Event("scroll"));
    loop.advance(32);
    expect(scroll.y).toBe(50);
    expect(scroll.progress).toBe(0);
  });

  it("request() re-measures a length that changed with no scroll and no resize", () => {
    const container = createElement();
    const probe = probeScroll(container);
    probe.setMetrics({ scrollHeight: 1000, clientHeight: 200 });
    const loop = createManualFrameLoop();
    const scroll = createScrollSource({ frame: loop, container });
    loop.advance(32);
    probe.reset();

    // A list appended rows: the content grew, and nothing the source can hear said so. The
    // request is the seam for exactly that, and it costs one layout read on the next frame.
    probe.setMetrics({ scrollHeight: 1600 });
    scroll.request();
    loop.advance(16);
    expect(probe.readCount("scrollHeight")).toBe(1);
    expect(scroll.length).toBe(1400);

    // A request after teardown is inert, not a throw (teardown order is not a programming
    // error) and must not wake the loop for a source that is gone.
    scroll.dispose();
    const frames = loop.stats.frames;
    scroll.request();
    loop.advance(64);
    expect(loop.stats.frames).toBe(frames);
    expect(scroll.length).toBe(1400);
  });

  it("a source disposed inside another read job does not sample the frame it was already part of", () => {
    const container = createElement();
    const probe = probeScroll(container);
    probe.setMetrics({ scrollHeight: 1000, clientHeight: 200 });
    const loop = createManualFrameLoop();
    let armed = false;
    let scroll: ScrollSource | undefined;
    // A read job in the same beat, registered first. The frame's job list is one snapshot, so
    // teardown here cannot un-register the sample job that is already queued behind it — which
    // is why the job checks its own state instead of trusting the subscription.
    loop.job({
      kind: "read",
      beat: "measure",
      name: "test:teardown",
      run: () => {
        if (armed) scroll?.dispose();
      },
    });
    scroll = createScrollSource({ frame: loop, container });
    loop.advance(32);
    probe.reset();

    armed = true;
    loop.advance(16);
    expect(probe.readCount("scrollTop")).toBe(0);
    expect(scroll.y).toBe(0);
  });
});

describe("the in-view fallback's geometry", () => {
  it("a two-value margin pairs the axes, and a three-value one also sets the bottom", () => {
    const element = createElement();
    const rect = probeRect(element);
    const loop = createManualFrameLoop();
    const { innerWidth, innerHeight } = window;

    // 5px past the right and bottom edges. "0px 20px" is top/bottom 0, left/right 20 — so it
    // grows the box sideways only, while "0px 20px 40px" grows the bottom too (CSS shorthand:
    // top, horizontal, bottom).
    rect.set({ x: innerWidth + 5, y: innerHeight + 5, width: 10, height: 10 });
    const pairs = createInView(element, { frame: loop, margin: "0px 20px" });
    const three = createInView(element, { frame: loop, margin: "0px 20px 40px" });
    loop.advance(16);

    expect(pairs.inView).toBe(false);
    expect(three.inView).toBe(true);
  });

  it("a percentage margin resolves against the root's own axis, not the other one", () => {
    const element = createElement();
    const rect = probeRect(element);
    const loop = createManualFrameLoop();
    const { innerWidth, innerHeight } = window;
    // The discriminating case only exists while the viewport is wider than it is tall; the
    // margin below is between 10% of each, so measuring it on the wrong axis flips the answer.
    expect(innerWidth).toBeGreaterThan(innerHeight);
    const past = (innerWidth + innerHeight) / 20;

    rect.set({ x: innerWidth + past, y: 0, width: 5, height: 5 });
    const grown = createInView(element, { frame: loop, margin: "10%" });
    loop.advance(16);
    expect(past).toBeLessThan(innerWidth / 10);
    expect(grown.inView).toBe(true);
  });

  it("a zero-area element and an element beside the root are not intersections", () => {
    const zero = createElement();
    probeRect(zero).set({ x: 0, y: 100, width: 0, height: 50 });
    const beside = createElement();
    probeRect(beside).set({ x: window.innerWidth + 200, y: 0, width: 50, height: 50 });
    const loop = createManualFrameLoop();
    const zeroArea = createInView(zero, { frame: loop });
    const outside = createInView(beside, { frame: loop });
    loop.advance(16);

    // A zero-area element cannot be seen, and its visible fraction would be 0/0 — a NaN
    // comparison that answers differently with and without a threshold.
    expect(zeroArea.inView).toBe(false);
    expect(outside.inView).toBe(false);
  });

  it("an element root clips the intersection, and a Document root means the viewport", () => {
    const root = createElement();
    probeRect(root).set({ x: 0, y: 0, width: 100, height: 100 });
    const element = createElement();
    probeRect(element).set({ x: 300, y: 300, width: 50, height: 50 });

    const loop = createManualFrameLoop();
    const clipped = createInView(element, { frame: loop, root });
    // A document is not an element: the observer's own default (the viewport) is what it means,
    // rather than reading scrollWidth off a Document as if it were a box.
    const viewportOnly = createInView(element, { frame: loop, root: document });
    loop.advance(16);

    expect(clipped.inView).toBe(false);
    expect(viewportOnly.inView).toBe(true);
  });

  it("a cache and an environment the host passes are not closed by the source", () => {
    const element = createElement();
    probeRect(element).set({ x: 0, y: 100, width: 10, height: 10 });
    const cache = createRectCache(document);
    const environment = createEnvironment(window);
    const cacheDispose = vi.spyOn(cache, "dispose");
    const environmentDispose = vi.spyOn(environment, "dispose");
    const loop = createManualFrameLoop();

    const inView = createInView(element, { frame: loop, cache, environment });
    loop.advance(16);
    expect(inView.inView).toBe(true);

    inView.dispose();
    // What the source created it closes; what the host passed is not this module's to close.
    expect(cacheDispose).not.toHaveBeenCalled();
    expect(environmentDispose).not.toHaveBeenCalled();
    cache.dispose();
    environment.dispose();
  });

  it("an element from a document with no window is measured against the global viewport", () => {
    const detached = document.implementation.createHTMLDocument("detached");
    expect(detached.defaultView).toBeNull();
    const element = detached.createElement("div");
    probeRect(element).set({ x: 10, y: 10, width: 10, height: 10 });

    const loop = createManualFrameLoop();
    const inView = createInView(element, { frame: loop });
    loop.advance(16);
    // No window of its own to ask, so the fallback uses the global one rather than throwing:
    // a component that moved between documents still answers.
    expect(inView.inView).toBe(true);
  });
});

describe("the in-view source's lifetime", () => {
  it("a listener that disposes the source stops the dispatch it is inside", () => {
    const instances = installObserver();
    const inView = createInView(createElement());
    const observer = firstObserver(instances);
    const seen: boolean[] = [];
    inView.subscribe(() => {
      inView.dispose();
    });
    inView.subscribe((value) => seen.push(value));

    observer.fire([{ isIntersecting: true }]);
    // The answer was taken before the listeners ran; the second listener never hears about a
    // source that is already gone.
    expect(inView.inView).toBe(true);
    expect(seen).toEqual([]);
    expect(observer.disconnected).toBe(true);
  });

  it("once() stops the source, and releasing it after that stop is inert", () => {
    const instances = installObserver();
    const inView: InView = createInView(createElement(), { once: true });
    const observer = firstObserver(instances);
    observer.fire([{ isIntersecting: true }]);
    expect(observer.disconnected).toBe(true);

    // The observer already stopped it, so teardown releases nothing twice, and a second
    // dispose() is inert rather than a double-disconnect.
    inView.dispose();
    inView.dispose();
    expect(inView.inView).toBe(true);
  });

  it("an observer that delivers an empty batch changes nothing", () => {
    const instances = installObserver();
    const inView = createInView(createElement());
    const observer = firstObserver(instances);
    const seen: boolean[] = [];
    inView.subscribe((value) => seen.push(value));

    // A batch with no entry is not an answer: the source keeps its last one rather than reading
    // undefined as "the element is gone".
    observer.fire([]);
    expect(inView.inView).toBe(false);
    expect(seen).toEqual([]);
  });

  it("with no frame passed, the fallback measures on the process loop and releases it on dispose", () => {
    const element = createElement();
    const rect = probeRect(element);
    rect.set({ x: 0, y: 100, width: 10, height: 10 });

    const inView = createInView(element);
    // The process loop is a real one, so no frame is delivered inside this test: the source
    // answers the constructor's false until one runs — the same "never measure during render"
    // contract as a host-supplied loop.
    expect(rect.calls()).toBe(0);
    expect(inView.inView).toBe(false);

    inView.dispose();
    // The seam for the module singleton, so this file leaves no requestAnimationFrame behind.
    resetProcessFrameLoop();
  });

  it("a source disposed inside another read job does not measure the frame it was already part of", () => {
    const element = createElement();
    const rect = probeRect(element);
    rect.set({ x: 0, y: 100, width: 10, height: 10 });
    const loop = createManualFrameLoop();
    let armed = false;
    let inView: InView | undefined;
    loop.job({
      kind: "read",
      beat: "measure",
      name: "test:teardown",
      run: () => {
        if (armed) inView?.dispose();
      },
    });
    inView = createInView(element, { frame: loop });
    loop.advance(16);
    expect(inView.inView).toBe(true);
    const calls = rect.calls();

    armed = true;
    loop.advance(16);
    // The measure job was in this frame's snapshot, so it runs and finds its source gone: no
    // measurement, and no notification a disposed host cannot hear.
    expect(rect.calls()).toBe(calls);
  });
});
