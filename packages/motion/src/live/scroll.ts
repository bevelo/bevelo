// Scroll-linked values and in-view: the two things a page position can drive.
//
// A scroll source is a track *source*, not a track: `scroll.y` is a plain number the
// host's intent function reads, so a parallax, a progress bar and a sticky header are
// `intent: () => scroll.y` or `intent: () => -scroll.progress * 400` and the stage does the
// travelling. That split is the whole design — the page position is state the engine does
// not own, and an intent is how a host hands state to it.
//
// Five decisions shape this file.
//
// 1. The position is sampled once per frame, in the read pass, not from the scroll event.
//    A scroll event fires at whatever cadence the compositor happens to use and is
//    delivered before the frame it belongs to, so a value written from the handler is
//    already a frame old by the time the stage samples it — which is exactly what a
//    parallax shows as lag. The handler's only job here is to say "ask for a frame".
//    Rejected alternative: read `scrollTop` in the handler and store it, which is also a
//    layout read outside the pass the frame asserts reads belong to.
//
// 2. The source asks for a frame while the position is still moving, then stops.
//    Registering a job is not standing demand (§18), so a settled page has to go quiet:
//    the sample requests a successor only when the position changed since the previous
//    sample, and the frame after the last change is the quiet one.
//
// 3. The metrics are event-driven, not per-frame. `scrollHeight`/`clientHeight` are the
//    expensive half (they can force layout) and change on a scroll (a lazy list grows) or a
//    resize, not between them. The handlers set a dirty flag and request; the read pass
//    measures the pair only then.
//
// 4. The viewport is `document.scrollingElement`, not `window.scrollY`. One element answers
//    both the position and the metrics, so the two cannot come from different sources;
//    `scrollY` beside `documentElement.scrollHeight` can disagree during a document swap,
//    and a test cannot stub "the document" as one object. Rejected alternative:
//    `window.scrollY`, a second source for a number the scrolling element already has.
//
// 5. `progress` and `length` follow one axis: the named one, or y for "both". Two numbers
//    cannot describe scroll progress on two axes at once, and a magnitude (`hypot`) is not
//    progress. Rejected alternative: a second length/progress pair for "both", which
//    doubles the surface for an axis pairing no page actually has.
//
// In-view is the same shape: a boolean source the host reads, with a subscription for hosts
// that must render from it. It uses IntersectionObserver when the document has one — the
// browser's own answer, computed off the main thread and clipped by whatever ancestor
// actually clips the element, which a viewport rect cannot know — and a per-frame rect check
// when it does not. That fallback is a correctness seam for jsdom 26 and engines without an
// observer, not an optimisation: a very large list still wants the observer, and a test that
// cannot install one still needs the behaviour. It intersects the element against one root
// box, not against every clipping ancestor, which is the second reason the observer is the
// default. Rejected alternative: no fallback, which makes every "appears on scroll" component
// test need a browser and every old engine report false forever.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { createEnvironment, createRectCache } from "@ui-kit/runtime";
import { processFrameLoop } from "./frame";
import type { Environment, FrameLoop, Rect, RectCache } from "@ui-kit/runtime";

const NOOP = (): void => {};

/** One scroll position, or both. "both" names y as the primary axis for progress/length. */
export type ScrollAxis = "x" | "y" | "both";

/**
 * What a scroll source reports. Replaced, and frozen, only when a number changed, so
 * `before === after` answers "did anything change" without reading the fields — the same
 * rule the gesture snapshot follows, and what a React adapter needs for
 * useSyncExternalStore.
 */
export interface ScrollState {
  /** Horizontal position in px. 0 when the axis does not sample x. */
  readonly x: number;
  /** Vertical position in px. 0 when the axis does not sample y. */
  readonly y: number;
  /** The primary axis's position over its scrollable length, clamped to 0..1. */
  readonly progress: number;
  /** The primary axis's scrollable length in px: scrollHeight - clientHeight (or the width pair). */
  readonly length: number;
}

/** What a scroll source needs to run. */
export interface ScrollSourceOptions {
  /**
   * The loop the position is sampled on. Required, not defaulted: a source is a sensor and
   * has no element to inherit a loop from, and a default here would hide the second clock
   * a browser test and a manual test must not have. Rejected alternative: a process loop
   * like the stage's, which would let two loops disagree about the ordering guarantee.
   */
  readonly frame: FrameLoop;
  /**
   * The scrollable element. Defaults to the document's viewport. It must be the element
   * that owns the overflow, not a wrapper around it: a wrapper's scrollTop is 0 forever.
   */
  readonly container?: Element;
  /** Which axes to sample. Defaults to "y". */
  readonly axis?: ScrollAxis;
  /** A label for diagnostics and frame job names. */
  readonly name?: string;
}

/**
 * A scroll position as a source a host's intent reads. `y`/`x`/`progress`/`length` are
 * reads of the last sampled frame: cheap, no layout, safe inside an intent.
 */
export interface ScrollSource {
  /** Horizontal position in px, from the last sampled frame. */
  readonly x: number;
  /** Vertical position in px, from the last sampled frame. */
  readonly y: number;
  /** The primary axis's progress through the scrollable length, 0..1. */
  readonly progress: number;
  /** The primary axis's scrollable length in px. */
  readonly length: number;
  /** The four numbers as one object; same identity until one of them changes. */
  readonly state: ScrollState;
  /**
   * Re-measures the metrics on the next frame. The seam for content that changed size
   * without a scroll or a resize the source can hear — a list that appended rows, a panel
   * that expanded — because the alternative is observing every child of the container,
   * which is the one thing a big list must not pay for.
   */
  request(): void;
  /** Fires with the new numbers only when one actually changed. Returns the unsubscribe. */
  subscribe(listener: (state: ScrollState) => void): () => void;
  /** Removes every listener and the frame job, so nothing is sampled or reported again. */
  dispose(): void;
}

/** Unknown axes are reachable from JavaScript, where the union is not enforced. */
function resolveAxis(axis: string): ScrollAxis {
  switch (axis) {
    case "x":
    case "y":
    case "both":
      return axis;
    default:
      // Rejected alternative: defaulting to "y", which silently hides a typo in a host's
      // config behind a source that looks like it works but reads the wrong axis.
      throw new TypeError('scroll has an unknown axis: "' + axis + '"');
  }
}

function clamp01(value: number): number {
  // Negative positions are real: an overscroll bounce reports one, and a progress bar
  // must read 0 there, not a negative width.
  return Math.min(1, Math.max(0, value));
}

/** The document a source reads when the host named no container. */
function currentDocument(): Document | null {
  // Read off globalThis rather than with `typeof document`: a free reference throws in
  // Node and in a worker, and this module must import cleanly on a server.
  const holder: { document?: Document } = globalThis;
  return holder.document ?? null;
}

/**
 * The element whose scrollTop is the page's scroll position. `scrollingElement` is null in
 * an XML document and undefined in jsdom 26; both mean "fall back to the root element",
 * which is what standards mode scrolls anyway.
 */
function viewportScroller(doc: Document): Element {
  return doc.scrollingElement ?? doc.documentElement;
}

/**
 * A source with no document to read: a server render. Inert rather than a throw, for the
 * same reason createEnvironment answers a server with an inert environment — the component
 * that owns this object renders on the server too, and a throw there turns a page into a 500.
 */
function createInertScroll(): ScrollSource {
  return {
    x: 0,
    y: 0,
    progress: 0,
    length: 0,
    state: Object.freeze({ x: 0, y: 0, progress: 0, length: 0 }),
    request: NOOP,
    subscribe: (): (() => void) => NOOP,
    dispose: NOOP,
  };
}

/** Creates a scroll source. The caller owns disposal. */
export function createScrollSource(options: ScrollSourceOptions): ScrollSource {
  const { frame, container } = options;
  const axis = resolveAxis(options.axis ?? "y");
  const label = options.name === undefined ? "scroll" : "scroll:" + options.name;
  const documentRef = container === undefined ? currentDocument() : container.ownerDocument;
  const scroller = container ?? (documentRef === null ? null : viewportScroller(documentRef));
  if (scroller === null) return createInertScroll();

  const readsX = axis === "x" || axis === "both";
  const readsY = axis === "y" || axis === "both";
  // Scroll does not bubble, but a viewport scroll's target is the *document*, not the
  // scrolling element, so the listener belongs on whichever of the two the host means.
  const eventTarget: EventTarget | null = container ?? documentRef;
  const resizeTarget = documentRef === null ? null : documentRef.defaultView;

  let metricsDirty = true;
  let length = 0;
  let state: ScrollState = Object.freeze({ x: 0, y: 0, progress: 0, length: 0 });
  const listeners = new Set<(state: ScrollState) => void>();
  let disposed = false;

  const measureLength = (): number =>
    axis === "x"
      ? scroller.scrollWidth - scroller.clientWidth
      : scroller.scrollHeight - scroller.clientHeight;

  const notify = (next: ScrollState): void => {
    // A copy, so a listener that subscribes or disposes during the dispatch cannot change
    // who hears about the change it is being told about.
    for (const listener of [...listeners]) {
      // A listener may dispose the source; "stops reporting" is a claim about this loop
      // too, not only about the next frame.
      if (disposed) return;
      listener(next);
    }
  };

  /**
   * The frame's only scroll work, and the only place in this module that touches layout:
   * both the read and the metric pair are read here, once, with every other read of the
   * frame and before any write.
   */
  const stopSampling = frame.job({
    kind: "read",
    beat: "measure",
    name: label + ":sample",
    run: (): void => {
      if (disposed) return;
      if (metricsDirty) {
        metricsDirty = false;
        length = Math.max(0, measureLength());
      }
      const x = readsX ? scroller.scrollLeft : state.x;
      const y = readsY ? scroller.scrollTop : state.y;
      const primary = axis === "x" ? x : y;
      const progress = length > 0 ? clamp01(primary / length) : 0;
      const moved = x !== state.x || y !== state.y;
      // A changed position means the next frame may see another one: request before the
      // notification, so a listener that disposes from inside its callback is not handed a
      // request for a source that is gone.
      if (moved) frame.request();
      if (!moved && progress === state.progress && length === state.length) return;
      state = Object.freeze({ x, y, progress, length });
      notify(state);
    },
  });

  const onActivity = (): void => {
    if (disposed) return;
    // A scroll can grow the content (a lazy list appending as the end approaches) and a
    // resize changes the client box, so the metrics are re-measured on the next frame
    // rather than on every frame of whatever else is animating.
    metricsDirty = true;
    frame.request();
  };

  eventTarget?.addEventListener("scroll", onActivity, { passive: true });
  resizeTarget?.addEventListener("resize", onActivity, { passive: true });

  return {
    get x(): number {
      return state.x;
    },
    get y(): number {
      return state.y;
    },
    get progress(): number {
      return state.progress;
    },
    get length(): number {
      return state.length;
    },
    get state(): ScrollState {
      return state;
    },

    request(): void {
      if (disposed) return;
      metricsDirty = true;
      frame.request();
    },

    subscribe(listener: (state: ScrollState) => void): () => void {
      // Subscribing after dispose is inert rather than a throw: teardown order between a
      // host and its children must not turn into a crash. The same answer createEnvironment
      // gives.
      if (disposed) return NOOP;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      stopSampling();
      eventTarget?.removeEventListener("scroll", onActivity);
      resizeTarget?.removeEventListener("resize", onActivity);
      listeners.clear();
      // The last sample is kept: a read after teardown answers the position the element
      // was left at, which is what a destroyed writer does with the style it wrote.
    },
  };
}

/** The observer constructor, as the engine reads it off the element's window. */
type ObserverConstructor = typeof IntersectionObserver;

/** How an element becomes a target, whichever measurement the platform offers. */
export interface InViewOptions {
  /**
   * Stop after the element *first becomes visible*. Defaults to false. The answer is final
   * once true — the element may leave and the source keeps reporting true — which is what
   * "reveal once and stay revealed" means. Rejected alternative: stop after the first
   * entry whatever it says, which would freeze an element mounted below the fold at "never
   * visible", the common case for anything that reveals on scroll.
   */
  readonly once?: boolean;
  /**
   * The observer's `rootMargin`, e.g. "0px 0px -20% 0px": positive grows the root, so
   * "100px" turns the element visible 100px before it enters. Percentages resolve against
   * the root's size. Validated here, because the fallback has to parse it anyway and a
   * typo should fail at creation rather than read as 0px in one path and 0 in the other.
   */
  readonly margin?: string;
  /**
   * The fraction of the element that must be inside the root, 0..1. Defaults to 0, which
   * means "any part". 1 means the whole element, which is the observer's last threshold.
   */
  readonly amount?: number;
  /** The clipping root. Defaults to the viewport, the observer's own default. */
  readonly root?: Element | Document | null;
  /**
   * The loop the per-frame fallback measures on. Ignored when the document has an
   * IntersectionObserver, which needs no frame at all.
   */
  readonly frame?: FrameLoop;
  /**
   * A rect cache shared with the rest of the app. Defaults to one created here and
   * disposed with the source; a cache you pass in is never disposed, because it is not
   * this module's to close (the same rule the drag controller follows with the space's).
   */
  readonly cache?: RectCache;
  /** The environment the fallback reads the viewport from. Defaults to one created here. */
  readonly environment?: Environment;
}

/** A boolean source the host reads, and may render from. */
export interface InView {
  /**
   * True while the element is inside the root. The first answer is false: it is measured in
   * the read pass, never in the constructor, because a synchronous measure there is the
   * forced layout inside a renderer's commit that the frame exists to prevent — so an
   * element already in view reports true on the frame after it mounts, not on the line that
   * created it.
   */
  readonly inView: boolean;
  /**
   * Fires with the new answer only when it changed. Returns the unsubscribe.
   *
   * The second argument is the observer's own IntersectionObserverEntry when the
   * platform has one; on the per-frame measurement fallback there is no entry to
   * hand over, so it is undefined — a listener that needs entry fields must check.
   */
  subscribe(listener: (inView: boolean, entry?: IntersectionObserverEntry) => void): () => void;
  /** Releases the observer (or the job and listeners) and stops reporting. */
  dispose(): void;
}

/** One `rootMargin` token: pixels, or a percentage of the root's matching dimension. */
interface MarginToken {
  readonly value: number;
  readonly percent: boolean;
}

const ZERO_MARGIN: MarginToken = Object.freeze({ value: 0, percent: false });

const MARGIN_TOKEN = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(px|%)$/;

function parseMarginToken(token: string): MarginToken {
  const match = MARGIN_TOKEN.exec(token);
  if (match === null) {
    throw new TypeError(
      'createInView: margin "' + token + '" is not a px or % length (rootMargin syntax)',
    );
  }
  const value = Number.parseFloat(match[1] ?? "");
  return { value: Number.isFinite(value) ? value : 0, percent: match[2] === "%" };
}

/** CSS shorthand expansion: 1 value all round, 2 vertical/horizontal, 3 top/horizontal/bottom, 4 clockwise. */
function parseRootMargin(
  margin: string,
): readonly [MarginToken, MarginToken, MarginToken, MarginToken] {
  const parts = margin.trim().split(/\s+/).filter((part) => part.length > 0);
  if (parts.length === 0) {
    throw new TypeError('createInView: margin "' + margin + '" is empty');
  }
  if (parts.length > 4) {
    throw new TypeError('createInView: margin "' + margin + '" has more than four values');
  }
  const tokens = parts.map(parseMarginToken);
  const tokenAt = (index: number): MarginToken => tokens[index] ?? ZERO_MARGIN;
  const top = tokenAt(0);
  if (tokens.length === 1) return [top, top, top, top];
  const right = tokenAt(1);
  if (tokens.length === 2) return [top, right, top, right];
  const bottom = tokenAt(2);
  if (tokens.length === 3) return [top, right, bottom, right];
  return [top, right, bottom, tokenAt(3)];
}

/** A root box, grown or shrunk by the margin. */
interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

function resolveInsets(
  margins: readonly [MarginToken, MarginToken, MarginToken, MarginToken],
  rootWidth: number,
  rootHeight: number,
): Insets {
  const [top, right, bottom, left] = margins;
  // Vertical margins resolve against the root's height and horizontal ones against its
  // width: a percentage margin has to mean the same thing as the px one next to it, and
  // the axis it is measured on is the axis it insets.
  return {
    top: top.percent ? (top.value / 100) * rootHeight : top.value,
    right: right.percent ? (right.value / 100) * rootWidth : right.value,
    bottom: bottom.percent ? (bottom.value / 100) * rootHeight : bottom.value,
    left: left.percent ? (left.value / 100) * rootWidth : left.value,
  };
}

function expand(bounds: Rect, insets: Insets): Rect {
  return {
    x: bounds.x - insets.left,
    y: bounds.y - insets.top,
    width: bounds.width + insets.left + insets.right,
    height: bounds.height + insets.top + insets.bottom,
  };
}

/** Whether at least `amount` of the element is inside the root box. */
function intersects(rect: Rect, bounds: Rect, amount: number): boolean {
  const area = rect.width * rect.height;
  // A zero-area element cannot be seen, and the ratio would be 0/0 — a NaN comparison that
  // silently answers false with a threshold and true without one.
  if (area <= 0) return false;
  const overlapWidth =
    Math.min(rect.x + rect.width, bounds.x + bounds.width) - Math.max(rect.x, bounds.x);
  if (overlapWidth <= 0) return false;
  const overlapHeight =
    Math.min(rect.y + rect.height, bounds.y + bounds.height) - Math.max(rect.y, bounds.y);
  if (overlapHeight <= 0) return false;
  if (amount <= 0) return true;
  // A margin can make the root larger than the element, so the visible fraction can exceed
  // 1 and has to be clamped before comparing with "the whole element is inside".
  return Math.min(1, (overlapWidth * overlapHeight) / area) >= amount;
}

/** A fraction, validated at creation: NaN would silently never match a threshold. */
function resolveAmount(amount: number): number {
  if (!Number.isFinite(amount) || amount < 0 || amount > 1) {
    throw new RangeError("createInView: amount must be between 0 and 1, received " + amount);
  }
  return amount;
}

/** Structural, because a root can belong to another document (an iframe) in the fallback. */
function isElement(node: Element | Document | null): node is Element {
  return node !== null && node.nodeType === Node.ELEMENT_NODE;
}

/**
 * The observer this document has, or none. Read at creation rather than at import: a
 * module-level reference freezes the answer for a page whose polyfill loads later, and a
 * server import must not care either way.
 */
function resolveObserver(element: Element): ObserverConstructor | null {
  const fromView: ObserverConstructor | undefined = element.ownerDocument.defaultView?.IntersectionObserver;
  if (fromView !== undefined) return fromView;
  // A test or a worker may have installed it on the global instead of the view.
  const fromGlobal: ObserverConstructor | undefined = (
    globalThis as { IntersectionObserver?: ObserverConstructor }
  ).IntersectionObserver;
  return fromGlobal ?? null;
}

/**
 * The loop the fallback measures on when the host passed none.
 *
 * Created on first use, not at import: importing this module on a server must not build a
 * loop nothing will run. Rejected alternative: a module-level loop constant. Reported
 * contract gap: stage.ts keeps the same private process loop, so an observer-less engine
 * ends up with two rAF chains until the barrel exports one shared process loop.
 */
/** Creates an in-view source for one element. The caller owns disposal. */
export function createInView(element: Element, options: InViewOptions = {}): InView {
  const once = options.once ?? false;
  const amount = resolveAmount(options.amount ?? 0);
  const margins = options.margin === undefined ? null : parseRootMargin(options.margin);
  const root = options.root ?? null;

  let visible = false;
  let stopped = false;
  let disposed = false;
  const listeners = new Set<(inView: boolean, entry?: IntersectionObserverEntry) => void>();

  /** Releases whatever measurement this source started; assigned by the path it took. */
  let release: () => void = NOOP;

  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    release();
  };

  const report = (next: boolean, entry?: IntersectionObserverEntry): void => {
    if (next === visible) return;
    visible = next;
    for (const listener of [...listeners]) {
      if (disposed) return;
      listener(next, entry);
    }
    // After the notification: the host must hear "true" before the source stops caring,
    // otherwise once() turns a reveal into no event at all.
    if (next && once) stop();
  };

  const Observer = resolveObserver(element);

  if (Observer !== null) {
    const init: IntersectionObserverInit = { threshold: amount };
    if (options.root !== undefined) init.root = options.root;
    if (options.margin !== undefined) init.rootMargin = options.margin;
    const observer = new Observer((entries) => {
      if (disposed || stopped) return;
      // The last entry is the newest; the observer reports one entry per target, but a
      // queue delivered late can carry more, and the newest answer is the true one.
      const entry = entries[entries.length - 1];
      if (entry === undefined) return;
      report(entry.isIntersecting, entry);
    }, init);
    observer.observe(element);
    release = () => {
      observer.disconnect();
    };
  } else {
    const frame = options.frame ?? processFrameLoop();
    const cache: RectCache = options.cache ?? createRectCache(element.ownerDocument);
    const ownedCache = options.cache === undefined ? cache : null;
    const environment: Environment =
      options.environment ?? createEnvironment(element.ownerDocument.defaultView ?? undefined);
    const ownedEnvironment = options.environment === undefined ? environment : null;
    const rootElement = isElement(root) ? root : null;

    const measure = (): boolean => {
      // The *layout* box, from the runtime cache: measuring the painted box would let the
      // element's own entrance animation move it in and out of the root, which is a
      // flicker the browser's observer does not have.
      const rect = cache.read(element);
      let bounds: Rect;
      if (rootElement !== null) {
        bounds = cache.read(rootElement);
      } else {
        const viewport = environment.viewport();
        bounds = { x: 0, y: 0, width: viewport.width, height: viewport.height };
      }
      const rootBox =
        margins === null ? bounds : expand(bounds, resolveInsets(margins, bounds.width, bounds.height));
      return intersects(rect, rootBox, amount);
    };

    const stopMeasuring = frame.job({
      kind: "read",
      beat: "measure",
      name: "inView:measure",
      run: (): void => {
        if (disposed || stopped) return;
        report(measure());
      },
    });

    // The cache's invalidation *is* the scroll/resize signal: it already listens to both,
    // once, on the document — a second pair of listeners here would be a second
    // invalidation policy for the same events. A frame is delivered after the event
    // dispatch finishes, so the cache has been invalidated by the time the job measures.
    const stopWatching = cache.onChange(() => frame.request());

    release = () => {
      stopMeasuring();
      stopWatching();
      // Only what this source created is closed here: a shared cache and environment
      // belong to whoever passed them.
      ownedCache?.dispose();
      ownedEnvironment?.dispose();
    };
  }

  return {
    get inView(): boolean {
      return visible;
    },

    subscribe(listener: (inView: boolean, entry?: IntersectionObserverEntry) => void): () => void {
      // Inert after dispose, for the same reason the scroll source is: teardown order is
      // not a programming error.
      if (disposed) return NOOP;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      stop();
      listeners.clear();
    },
  };
}
