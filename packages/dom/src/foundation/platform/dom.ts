// The one adapter: every DOM read and every listener the platform foundation
// needs, and not one decision.
//
// The rule the wave-1 domains follow holds here too. A decision that lives in a
// DOM helper is a decision nobody can test, so everything below does two things
// only — read the environment into the value a pure module takes, and act on the
// value a pure module returns. Where a browser is missing an API the adapter says
// so by doing nothing and by answering "unsupported", never by guessing a default
// the pure module would then have to distrust.
//
// Each entry point takes the window or document it works on. Nothing here reaches
// for a global: an overlay inside an iframe, a component in a shadow root and a
// test that builds its own document all work the same way, and a second copy of
// this file is not needed for the second document.
//
// @experimental — the shape may change in any minor release; it becomes semver-stable
// when a component ships on it.

import { listen } from "@bevelo/runtime/events";
import {
  canReadClipboard,
  clipboardFailure,
  clipboardStrategy,
  type ClipboardEnvironment,
  type ClipboardPort,
  type ClipboardRead,
  type ClipboardWrite,
} from "./clipboard";
import { scrollLockEdits } from "./document-policy";
import { platformOf, type KeyboardPlatform } from "./environment";
import {
  MEDIA_QUERIES,
  mediaChanges,
  mediaSnapshot,
  type MediaAspect,
  type MediaSnapshot,
} from "./media";
import {
  applyResizeBatch,
  scrollEdges,
  type ObservationPlan,
  type ResizeState,
  type ScrollEdges,
} from "./observation";
import {
  idleThreshold,
  pointerActivity,
  pointerIdle,
  pointerState,
  type PointerSignal,
  type PointerState,
} from "./pointer";
import { coveredBottom, sameViewport, viewportMetrics, type Insets, type ViewportMetrics } from "./viewport";
import { crossedVisibility } from "./visibility";

/** A cleanup: the one shape every helper below returns. */
export type AdapterCleanup = () => void;

// ---------------------------------------------------------------------------
// Platform and viewport reads
// ---------------------------------------------------------------------------

/**
 * Which platform this window is on, for a shortcut display.
 *
 * The fields are read here and classified in `environment.ts`; a caller that
 * renders a hint for another platform passes `platformOf` a probe of its own
 * instead of calling this.
 * @experimental
 */
export function readPlatform(view: Window): KeyboardPlatform {
  const navigator_ = view.navigator as Navigator & {
    readonly userAgentData?: { readonly platform?: string };
  };
  const userAgentDataPlatform = navigator_.userAgentData?.platform;
  return platformOf({
    userAgent: navigator_.userAgent,
    platform: navigator_.platform,
    ...(userAgentDataPlatform === undefined ? {} : { userAgentDataPlatform }),
    maxTouchPoints: navigator_.maxTouchPoints,
  });
}

/** Whether an environment-provided object exists. The library types promise these
 * fields because every current browser has them; the engines old enough to be
 * without one report `undefined` or `null` at runtime, and both mean "no". */
function present<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/** The safe-area probe, one per document. A fixed zero-size element that reads the
 * `env()` insets through its padding: `env()` cannot be read from script, and a
 * stylesheet that declared the insets would be a second copy of the numbers. */
const probes = /* @__PURE__ */ new WeakMap<Document, HTMLElement>();

const SAFE_AREA_SIDES: readonly (keyof Insets)[] = ["top", "right", "bottom", "left"];

function probeFor(doc: Document): HTMLElement {
  const existing = probes.get(doc);
  if (existing !== undefined && existing.isConnected) {
    return existing;
  }
  const probe = existing ?? doc.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.setAttribute("data-bevelo-safe-area", "");
  probe.style.cssText =
    "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
    SAFE_AREA_SIDES.map(
      (side) => "padding-" + side + ":env(safe-area-inset-" + side + ",0px)",
    ).join(";");
  (doc.body ?? doc.documentElement).append(probe);
  probes.set(doc, probe);
  return probe;
}

function styleLength(style: CSSStyleDeclaration, property: string): number {
  const value = Number.parseFloat(style.getPropertyValue(property));
  return Number.isFinite(value) ? value : 0;
}

/**
 * The safe-area insets around a notch, a rounded corner or a home indicator.
 *
 * All zero unless the page opts into `viewport-fit=cover`, which is why a component
 * must not add them unconditionally: a page that has not opted in gets 0 here and
 * no extra padding, which is the browser's own behaviour.
 */
function readSafeArea(view: Window): Insets {
  const style = view.getComputedStyle(probeFor(view.document));
  return {
    top: styleLength(style, "padding-top"),
    right: styleLength(style, "padding-right"),
    bottom: styleLength(style, "padding-bottom"),
    left: styleLength(style, "padding-left"),
  };
}

/**
 * Read the metrics the page is drawn in, as the pure value describes them.
 *
 * A window without a visual viewport reports only the layout one and
 * {@link viewportMetrics} derives the rest: that is the correct split, because the
 * browser that lacks the API is the browser that cannot zoom.
 * @experimental
 */
export function readViewportMetrics(view: Window): ViewportMetrics {
  // The library type promises a visual viewport because every browser that
  // implements `innerWidth` now has one; the field is optional at runtime in
  // jsdom and in the engines old enough to have no zoom at all.
  const visual: VisualViewport | null | undefined = view.visualViewport;
  return viewportMetrics({
    layoutWidth: view.innerWidth,
    layoutHeight: view.innerHeight,
    ...(!present(visual)
      ? {}
      : {
        visualWidth: visual.width,
        visualHeight: visual.height,
        offsetX: visual.offsetLeft,
        offsetY: visual.offsetTop,
        scale: visual.scale,
      }),
    pixelRatio: view.devicePixelRatio,
    safeArea: readSafeArea(view),
  });
}

/**
 * Follow the viewport: window resizes, and the visual viewport's own resize and
 * scroll (the on-screen keyboard and the pinch-zoom are not window resizes).
 *
 * No call on subscribe, which is the rule the runtime's own environment follows:
 * a synchronous notification from a subscribe call is how a React effect ends up
 * updating state during render. The caller reads {@link readViewportMetrics} once
 * for the value it renders. A notification is skipped when the new metrics are the
 * same viewport at the half-pixel tolerance — a scrollbar appearing is a resize
 * event and not a resize anybody can see.
 * @experimental
 */
export function bindViewportMetrics(
  view: Window,
  onChange: (metrics: ViewportMetrics) => void,
): AdapterCleanup {
  const visual: VisualViewport | null | undefined = view.visualViewport;
  let last = readViewportMetrics(view);
  const emit = (): void => {
    const next = readViewportMetrics(view);
    if (sameViewport(last, next)) {
      return;
    }
    last = next;
    onChange(next);
  };
  const stopViewResize = listen(view, "resize", emit);
  const stopVisualResize = visual ? listen(visual, "resize", emit) : undefined;
  const stopVisualScroll = visual ? listen(visual, "scroll", emit) : undefined;
  return () => {
    stopViewResize();
    stopVisualResize?.();
    stopVisualScroll?.();
  };
}

/**
 * The on-screen keyboard's height on one element, as a CSS custom property.
 *
 * `coveredBottom` is the decision — how much of the layout viewport the visual
 * viewport no longer covers, which is the keyboard and not the URL bar (that
 * collapse resizes the layout viewport too). This writes it to `property`
 * (`--keyboard-inset` by default) in CSS pixels on bind and on every metrics
 * change, so a fixed bottom bar can ride above the keyboard with
 * `bottom: var(--keyboard-inset)`. The element's own value is restored on
 * release.
 *
 * Same contract as {@link bindViewportMetrics}: the write on bind is a style,
 * not a state update, so it cannot land during render; a document with no
 * window gets a no-op.
 * @experimental
 */
export function bindKeyboardInset(
  element: HTMLElement,
  options?: {
    /** The custom property to write. @default "--keyboard-inset" */
    readonly property?: string;
    /** Called with the inset whenever it is written, the first write included. */
    readonly onInset?: (pixels: number) => void;
  },
): AdapterCleanup {
  const view = element.ownerDocument.defaultView;
  if (view === null) {
    return () => { };
  }
  const property = options?.property ?? "--keyboard-inset";
  const previous = element.style.getPropertyValue(property);
  const priority = element.style.getPropertyPriority(property);
  const write = (pixels: number): void => {
    element.style.setProperty(property, pixels + "px");
    options?.onInset?.(pixels);
  };
  write(coveredBottom(readViewportMetrics(view)));
  const stop = bindViewportMetrics(view, (metrics) => write(coveredBottom(metrics)));
  return () => {
    stop();
    element.style.setProperty(property, previous, priority);
  };
}

// ---------------------------------------------------------------------------
// Media queries
// ---------------------------------------------------------------------------

/**
 * Read the media snapshot for a window.
 *
 * A window without `matchMedia` answers `undefined` for every query rather than
 * `false`: a browser that cannot be asked is not a browser that says "no", and the
 * pure builder's fallbacks are chosen for exactly that case. The width and height
 * are read here because they are the breakpoint's input and the orientation's
 * source of truth.
 * @experimental
 */
export function readMediaSnapshot(view: Window): MediaSnapshot {
  const query = view.matchMedia;
  const matches =
    typeof query === "function"
      ? (text: string): boolean | undefined => {
        try {
          return query.call(view, text).matches;
        } catch {
          // A malformed query from a host's own ladder, or an engine that
          // throws on an unsupported feature: an answer we do not have.
          return undefined;
        }
      }
      : (): undefined => undefined;
  const navigator_ = view.navigator as Navigator & { readonly maxTouchPoints?: number };
  return mediaSnapshot({
    width: view.innerWidth,
    height: view.innerHeight,
    touchPoints: navigator_.maxTouchPoints,
    matches,
  });
}

/**
 * Subscribe to the media preferences with one listener set for the window.
 *
 * Every query is opened once and every listener fans out to the same callback, so
 * a component that reads the snapshot does not open a `MediaQueryList` of its own
 * — the disagreement this module exists to remove. The deprecated `addListener` is
 * used where `addEventListener` is missing (Safari before 14), detected once per
 * list so add and remove always go through the same API. A resize is listened for
 * as well, because the breakpoint changes on width and no query reports that.
 *
 * The callback receives the aspects that changed, not the whole snapshot alone: a
 * phone rotating changes orientation and breakpoint and leaves the colour scheme
 * alone, and a subscriber that only draws a hover hint wants to hear about "hover"
 * and nothing else. No notification on subscribe, for the same reason as the
 * viewport.
 * @experimental
 */
export function bindMediaQueries(
  view: Window,
  onChange: (snapshot: MediaSnapshot, changes: readonly MediaAspect[]) => void,
): AdapterCleanup {
  const query = view.matchMedia;
  const lists: MediaQueryList[] = [];
  if (typeof query === "function") {
    for (const text of Object.values(MEDIA_QUERIES)) {
      lists.push(query.call(view, text));
    }
  }
  let last = readMediaSnapshot(view);
  const emit = (): void => {
    const next = readMediaSnapshot(view);
    const changes = mediaChanges(last, next);
    if (changes.length === 0) {
      return;
    }
    last = next;
    onChange(next, changes);
  };
  const bindings: { readonly list: MediaQueryList; readonly addListener: boolean }[] = [];
  for (const list of lists) {
    if (typeof list.addEventListener === "function") {
      list.addEventListener("change", emit);
      bindings.push({ list, addListener: false });
    } else if (typeof list.addListener === "function") {
      list.addListener(emit);
      bindings.push({ list, addListener: true });
    }
  }
  const stopViewResize = listen(view, "resize", emit);
  return () => {
    for (const { list, addListener } of bindings) {
      if (addListener) {
        list.removeListener(emit);
      } else {
        list.removeEventListener("change", emit);
      }
    }
    stopViewResize();
  };
}

// ---------------------------------------------------------------------------
// Observers
// ---------------------------------------------------------------------------

/** What one delivery from an observer means, already decided. */
export type ObservationReport =
  | { readonly kind: "resize"; readonly keys: readonly string[] }
  | { readonly kind: "intersection"; readonly entered: readonly string[]; readonly left: readonly string[] }
  | { readonly kind: "scroll"; readonly key: string; readonly edges: ScrollEdges };

/** The constructors as the window exposes them. Read off the window rather than the
 * global scope, so a test can install one on the window it passes and a host that
 * runs the kit in a worker's realm gets the realm's own. */
interface ResizeObserverLike {
  observe(target: Element, options?: { readonly box?: "border-box" | "content-box" | "device-pixel-content-box" }): void;
  disconnect(): void;
}
type ResizeObserverCtor = new (
  callback: (entries: readonly ResizeObserverEntry[]) => void,
) => ResizeObserverLike;

interface IntersectionObserverLike {
  observe(target: Element): void;
  disconnect(): void;
}
type IntersectionObserverCtor = new (
  callback: (entries: readonly IntersectionObserverEntry[]) => void,
  options?: { readonly threshold?: readonly number[]; readonly rootMargin?: string },
) => IntersectionObserverLike;

export interface ObservationOptions {
  /** The sub-pixel difference below which two sizes are the same; defaults to the
   * pure module's tolerance. */
  readonly tolerance?: number;
  /** The ratios an intersection observer fires at; defaults to [0], the "any part
   * visible" crossing a panel cares about. */
  readonly thresholds?: readonly number[];
}

/** The size of a resize entry, preferring the observed border box and falling back
 * to the rect for an environment that does not report box sizes. */
function sizeOfEntry(entry: ResizeObserverEntry): { width: number; height: number } {
  // `borderBoxSize` is an array of one in every engine that reports it and a single
  // object in the first implementations, so both shapes are read.
  const sizes = entry.borderBoxSize as unknown;
  const first = Array.isArray(sizes) ? (sizes[0] as ResizeObserverSize | undefined) : (sizes as ResizeObserverSize | undefined);
  if (first !== undefined && typeof first.inlineSize === "number" && typeof first.blockSize === "number") {
    return { width: first.inlineSize, height: first.blockSize };
  }
  const rect = entry.target.getBoundingClientRect();
  return { width: rect.width, height: rect.height };
}

/**
 * Start watching a plan: one resize observer, one intersection observer and one
 * capture-phase scroll listener for the whole plan.
 *
 * One observer per kind rather than one per element, because the browser delivers a
 * batch to a single callback: a page that observes twelve boxes gets one callback
 * per frame instead of twelve, and the pure layer turns that batch into one answer.
 * The scroll listener is on the document and in the capture phase because a scroll
 * does not bubble, and a capture listener on the document is the only way to hear a
 * container's scroll without adding one listener per container.
 *
 * `resolve` maps a plan key to the element it names. A key that resolves to nothing
 * is skipped rather than throwing: a box that has not rendered yet is the ordinary
 * first frame, and the caller binds again when it does. An environment without the
 * observer constructors keeps the initial measurement and gets no updates — the
 * adapter does not fake a resize loop.
 * @experimental
 */
export function bindObservation(
  view: Window,
  plan: ObservationPlan,
  resolve: (key: string) => Element | undefined,
  onChange: (report: ObservationReport) => void,
  options: ObservationOptions = {},
): AdapterCleanup {
  const doc = view.document;
  const byElement = new Map<Element, string>();
  const intersectionKeys = new Map<Element, string>();
  const scrollTargets = new Map<Element, string>();
  const resizeElements: Element[] = [];
  const intersectionElements: Element[] = [];
  for (const key of plan.resize) {
    const element = resolve(key);
    if (element === undefined) {
      continue;
    }
    byElement.set(element, key);
    resizeElements.push(element);
  }
  for (const key of plan.scroll) {
    const element = resolve(key);
    if (element !== undefined) {
      scrollTargets.set(element, key);
    }
  }
  for (const key of plan.intersection) {
    const element = resolve(key);
    if (element !== undefined) {
      intersectionKeys.set(element, key);
      intersectionElements.push(element);
    }
  }

  const cleanups: AdapterCleanup[] = [];

  const resizeCtor = (view as unknown as { readonly ResizeObserver?: ResizeObserverCtor })
    .ResizeObserver;
  if (resizeCtor !== undefined && resizeElements.length > 0) {
    let state: ResizeState | undefined;
    const observer = new resizeCtor((entries) => {
      const mapped = entries.map((entry) => ({
        key: byElement.get(entry.target) ?? "",
        size: sizeOfEntry(entry),
      }));
      const batch = applyResizeBatch(
        state,
        mapped.filter((entry) => entry.key !== ""),
        plan,
        options.tolerance === undefined ? {} : { tolerance: options.tolerance },
      );
      state = batch.state;
      if (batch.resized.length > 0) {
        onChange({ kind: "resize", keys: batch.resized });
      }
    });
    for (const element of resizeElements) {
      observer.observe(element, { box: plan.box });
    }
    cleanups.push(() => observer.disconnect());
  }

  const intersectionCtor = (
    view as unknown as { readonly IntersectionObserver?: IntersectionObserverCtor }
  ).IntersectionObserver;
  if (intersectionCtor !== undefined && intersectionElements.length > 0) {
    const seen = new Map<Element, boolean>();
    const observer = new intersectionCtor(
      (entries) => {
        const entered: string[] = [];
        const left: string[] = [];
        for (const entry of entries) {
          const key = intersectionKeys.get(entry.target);
          if (key === undefined) {
            continue;
          }
          const was = seen.get(entry.target) ?? false;
          const crossing = crossedVisibility(was, entry.intersectionRatio);
          seen.set(entry.target, entry.intersectionRatio > 0);
          if (crossing === "entered") {
            entered.push(key);
          } else if (crossing === "left") {
            left.push(key);
          }
        }
        if (entered.length > 0 || left.length > 0) {
          onChange({ kind: "intersection", entered, left });
        }
      },
      { threshold: options.thresholds ?? [0] },
    );
    for (const element of intersectionElements) {
      observer.observe(element);
    }
    cleanups.push(() => observer.disconnect());
  }

  if (scrollTargets.size > 0) {
    const onScroll: EventListener = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const key = scrollTargets.get(target);
      if (key === undefined) {
        return;
      }
      const element = target as Element & {
        scrollTop: number;
        scrollHeight: number;
        clientHeight: number;
        scrollLeft: number;
        scrollWidth: number;
        clientWidth: number;
      };
      onChange({
        kind: "scroll",
        key,
        edges: scrollEdges({
          scrollTop: element.scrollTop,
          scrollHeight: element.scrollHeight,
          clientHeight: element.clientHeight,
          scrollLeft: element.scrollLeft,
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
        }),
      });
    };
    cleanups.push(listen(doc, "scroll", onScroll, true));
  }

  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
}

// ---------------------------------------------------------------------------
// Pointer
// ---------------------------------------------------------------------------

/** The events the tracker listens for. `pointerleave` is not one of them: it is the
 * event that means "the pointer has gone", and counting it as activity would keep
 * a hint alive forever. */
const POINTER_EVENTS: readonly string[] = [
  "pointermove",
  "pointerdown",
  "pointerup",
  "pointercancel",
  "wheel",
];

/**
 * What a caller gets back from {@link trackPointer}.
 * @experimental
 */
export interface PointerTracker {
  /** The current state. */
  state(): PointerState;
  /** Re-answer the idle question now, emitting if the answer changed. The idle
   * timer calls this; a test calls it after moving its own clock. */
  check(): void;
  /** Removes the listeners and the timer. */
  stop(): void;
}

export interface PointerTrackerOptions {
  /** How long a still pointer stays awake; defaults to {@link IDLE_AFTER}. */
  readonly idleAfter?: number;
  /** The clock. Defaults to the window's `performance.now`; a test passes its own. */
  readonly now?: () => number;
  /** Receives the state whenever the answer changes — an idle flip, a press, a
   * change of device. */
  onChange?: (state: PointerState, idle: boolean) => void;
}

/**
 * Track the pointer for a window.
 *
 * The timer is scheduled from the clock the caller gave, not from the event: the
 * next idle flip is "threshold minus the time already waited", so a pointer that
 * moved 2900 ms into a 3000 ms window flips 100 ms later. The answer itself is
 * always {@link pointerIdle}'s, so the timer is an optimisation and never the
 * source of truth — an early or late timer changes when the callback runs, never
 * what it says.
 * @experimental
 */
export function trackPointer(
  view: Window,
  options: PointerTrackerOptions = {},
): PointerTracker {
  const clock = options.now ?? ((): number => view.performance.now());
  const threshold = idleThreshold(
    options.idleAfter === undefined ? {} : { idleAfter: options.idleAfter },
  );
  let state = pointerState(clock());
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idle = false;
  let kind = state.kind;
  let pressing = state.pressing;

  const emit = (): void => {
    const now = pointerIdle(state, clock(), { idleAfter: threshold });
    if (now.idle === idle && state.kind === kind && state.pressing === pressing) {
      return;
    }
    idle = now.idle;
    kind = state.kind;
    pressing = state.pressing;
    options.onChange?.(state, idle);
  };

  const schedule = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (state.pressing) {
      // A press keeps the tracker awake; the pointerup reschedules.
      return;
    }
    const waited = pointerIdle(state, clock(), { idleAfter: threshold }).waited;
    timer = setTimeout(
      () => {
        timer = undefined;
        check();
      },
      Math.max(0, threshold - waited),
    );
  };

  const check = (): void => {
    emit();
    if (timer === undefined && !idle && !state.pressing) {
      schedule();
    }
  };

  const onEvent: EventListener = (event) => {
    const pointerEvent = event as PointerEvent;
    const signal: PointerSignal = {
      type: event.type,
      ...(typeof pointerEvent.pointerType === "string" && pointerEvent.pointerType !== ""
        ? { pointerType: pointerEvent.pointerType }
        : {}),
    };
    state = pointerActivity(state, signal, clock());
    emit();
    schedule();
  };

  const stops = POINTER_EVENTS.map((type) => listen(view, type, onEvent, { passive: true }));
  schedule();

  return {
    state: () => state,
    check,
    stop(): void {
      for (const stop of stops) {
        stop();
      }
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Clipboard
// ---------------------------------------------------------------------------

/** The environment flags, read from the window. */
function clipboardEnvironment(view: Window): ClipboardEnvironment {
  const navigator_ = view.navigator as Navigator & { readonly clipboard?: Clipboard };
  const doc = view.document;
  return {
    api:
      typeof navigator_.clipboard?.writeText === "function" ||
      typeof navigator_.clipboard?.readText === "function",
    secure: view.isSecureContext === true,
    focused: typeof doc.hasFocus === "function" ? doc.hasFocus() : false,
    fallback: typeof doc.execCommand === "function" && doc.body !== null,
  };
}

/**
 * The synchronous copy route: a temporary textarea, selected, copied, removed.
 *
 * It is the only route an insecure context has, and the price is that the page's
 * selection changes and is not restored — a selection inside a text input cannot be
 * put back from here. The element is removed and focus returned whether the copy
 * worked or not, so a failure leaves no textarea behind.
 */
function copyWithCommand(doc: Document, text: string): boolean {
  if (typeof doc.execCommand !== "function" || doc.body === null) {
    return false;
  }
  const active = doc.activeElement;
  const area = doc.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.setAttribute("aria-hidden", "true");
  area.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0";
  doc.body.append(area);
  let copied = false;
  try {
    area.select();
    copied = doc.execCommand("copy");
  } catch {
    copied = false;
  }
  area.remove();
  if (active instanceof HTMLElement) {
    active.focus();
  }
  return copied;
}

/**
 * The clipboard port for a window.
 *
 * Writes follow {@link clipboardStrategy}: the async API where it can be used, the
 * synchronous route where it cannot, and `unsupported` where neither exists. A
 * refused async write falls back to the synchronous route when the environment has
 * one — being refused for an unfocused document is exactly the case the fallback is
 * for — and the original reason is kept when the fallback fails too, because that
 * reason is the one that tells the user what to change.
 * @experimental
 */
export function createClipboardPort(view: Window): ClipboardPort {
  const writeText = async (text: string): Promise<ClipboardWrite> => {
    const environment = clipboardEnvironment(view);
    const strategy = clipboardStrategy(environment);
    const navigator_ = view.navigator as Navigator & { readonly clipboard?: Clipboard };
    if (strategy === "clipboard-api") {
      try {
        await navigator_.clipboard?.writeText(text);
        return { ok: true };
      } catch (error) {
        const reason = clipboardFailure(error);
        if (environment.fallback && copyWithCommand(view.document, text)) {
          return { ok: true };
        }
        return { ok: false, reason };
      }
    }
    if (strategy === "exec-command" && copyWithCommand(view.document, text)) {
      return { ok: true };
    }
    return { ok: false, reason: "unsupported" };
  };
  const readText = async (): Promise<ClipboardRead> => {
    const environment = clipboardEnvironment(view);
    const navigator_ = view.navigator as Navigator & { readonly clipboard?: Clipboard };
    if (!canReadClipboard(environment) || typeof navigator_.clipboard?.readText !== "function") {
      // An unfocused document is "denied", not "unsupported": the API is there and
      // the page may still use it once it has focus, so the message differs.
      return {
        ok: false,
        reason: environment.api && environment.secure ? "denied" : "unsupported",
      };
    }
    try {
      const text = await navigator_.clipboard.readText();
      return { ok: true, text: typeof text === "string" ? text : "" };
    } catch (error) {
      return { ok: false, reason: clipboardFailure(error) };
    }
  };
  return { writeText, readText };
}

// ---------------------------------------------------------------------------
// Page policies
// ---------------------------------------------------------------------------

interface ScrollLockState {
  count: number;
  restore: () => void;
}

const scrollLocks = /* @__PURE__ */ new WeakMap<Document, ScrollLockState>();

/**
 * Lock the page's scroll without moving it sideways.
 *
 * The scrollbar's width is measured from the document's client width; a document
 * that reports none (a hidden tab, jsdom, a display:none iframe) is treated as an
 * overlay scrollbar and gets no padding — a page whose client width cannot be read
 * must not be shifted by a made-up fifteen pixels.
 *
 * Counted per document, like the platform's own lock: nested modals share one lock
 * and only the last release restores the styles.
 * @experimental
 */
export function lockPageScroll(doc: Document): AdapterCleanup {
  const existing = scrollLocks.get(doc);
  if (existing !== undefined) {
    existing.count += 1;
    return releaseScrollLock(doc, existing);
  }
  const view = doc.defaultView;
  const html = doc.documentElement;
  const body = doc.body;
  const documentWidth = html.clientWidth;
  const scroll = view !== null && documentWidth > 0 ? view.innerWidth - documentWidth : 0;
  const style = view === null || body === null ? undefined : view.getComputedStyle(body);
  const edits = scrollLockEdits({
    scrollbarWidth: scroll,
    direction: style?.direction === "rtl" ? "rtl" : "ltr",
    paddingLeft: style === undefined ? 0 : Number.parseFloat(style.paddingLeft),
    paddingRight: style === undefined ? 0 : Number.parseFloat(style.paddingRight),
  });
  const previousOverflow = html.style.overflow;
  const previousPaddingLeft = body?.style.paddingLeft ?? "";
  const previousPaddingRight = body?.style.paddingRight ?? "";
  html.style.overflow = edits.overflow;
  if (body !== null && edits.padding !== undefined) {
    const value = edits.padding.value + "px";
    if (edits.padding.side === "left") {
      body.style.paddingLeft = value;
    } else {
      body.style.paddingRight = value;
    }
  }
  const state: ScrollLockState = {
    count: 1,
    restore: () => {
      html.style.overflow = previousOverflow;
      if (body !== null) {
        body.style.paddingLeft = previousPaddingLeft;
        body.style.paddingRight = previousPaddingRight;
      }
    },
  };
  scrollLocks.set(doc, state);
  return releaseScrollLock(doc, state);
}

function releaseScrollLock(doc: Document, state: ScrollLockState): AdapterCleanup {
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    state.count -= 1;
    if (state.count > 0) {
      return;
    }
    scrollLocks.delete(doc);
    state.restore();
  };
}

export interface InertRegionsOptions {
  /** Elements that stay interactive, with their ancestors: the modal's own
   * root, wherever it renders. */
  readonly except?: readonly Element[];
  /** Keeps an element the walk would make inert, like a node portalled from
   * inside a kept one, which the DOM alone cannot tell belongs to it. */
  readonly keeps?: (element: Element) => boolean;
}

/** Live regions: an announcement inside an inert subtree is never read. The
 * kit's own announcer carries `aria-live`, so it is one of them. */
const LIVE_REGIONS = '[aria-live]:not([aria-live="off"]),[role="status"],[role="alert"],[role="log"],output';

function parentAcrossShadow(node: Node): Node | null {
  const parent = node.parentNode;
  return typeof ShadowRoot !== "undefined" && parent instanceof ShadowRoot ? parent.host : parent;
}

/**
 * Make the page unreachable behind a modal.
 *
 * Everything becomes inert except the kept elements, their ancestors and the
 * page's live regions: along each kept element's path to the body, every
 * sibling goes inert, across shadow roots. Inerting siblings rather than whole
 * top-level regions is what keeps a live region inside the app announcing, and
 * what leaves each sibling's `inert` a fact a page can read on the element
 * itself. An element that already carries `inert` belongs to whoever set it and
 * is left alone, so the release removes only what this call added. Nesting is
 * the caller's: a second call adds nothing and its release would remove the
 * first call's attributes, so a modal stack calls this once per top layer
 * rather than once per layer.
 *
 * The page behind also stops scrolling by wheel, inner scrollers included, and
 * its own wheel and pinch handlers hear nothing. The browser's pinch zoom still
 * works.
 * @experimental
 */
export function applyInertRegions(doc: Document, options: InertRegionsOptions = {}): AdapterCleanup {
  const body = doc.body;
  if (body === null) {
    return () => { };
  }
  const except = options.except ?? [];
  const live = Array.from(body.querySelectorAll(LIVE_REGIONS));
  const all: Element[] = [...except, ...live];
  const targets = all.filter((element) => !all.some((other) => other !== element && other.contains(element)));
  const kept = new Set<Node>();
  for (const target of targets) {
    for (let node: Node | null = target; node !== null; node = parentAcrossShadow(node)) {
      kept.add(node);
    }
  }
  const applied: Element[] = [];
  // With nothing to keep, the whole page goes: every child of the body.
  const paths: readonly Node[] = targets.length > 0 ? targets : Array.from(body.children).slice(0, 1);
  for (const target of paths) {
    for (let node: Node | null = target; node !== null && node !== body; node = parentAcrossShadow(node)) {
      const parent = node.parentNode as ParentNode | null;
      for (const sibling of Array.from(parent?.children ?? [])) {
        if (kept.has(sibling) || sibling.hasAttribute("inert") || options.keeps?.(sibling) === true) {
          continue;
        }
        // Any element, not only HTML: an inline `<svg>` is a region a modal
        // covers too, and `inert` is an attribute every element can carry.
        sibling.setAttribute("inert", "");
        applied.push(sibling);
      }
    }
  }
  // `inert` ends clicks and focus but not scrolling: a wheel over an inert
  // scroller still scrolls it, and the event lands on its nearest live ancestor.
  // Touch is left alone: a listener that can cancel it makes every touch
  // scroll, the layer's own included, wait for script.
  const holdStill = (event: WheelEvent): void => {
    const path = event.composedPath();
    const elements = path.filter((node): node is Element => node instanceof Element);
    if (elements.some((element) => except.includes(element) || options.keeps?.(element) === true)) {
      return;
    }
    const first = path[0];
    if (!(first instanceof Node) || kept.has(first) || elements.some((element) => live.includes(element) || element.hasAttribute("inert"))) {
      // A canvas that pans or zooms itself listens on an ancestor that stayed live.
      event.stopPropagation();
      if (!event.ctrlKey) {
        event.preventDefault();
      }
    }
  };
  const stopWheel = listen(doc, "wheel", holdStill, { capture: true, passive: false });
  return () => {
    stopWheel();
    for (const element of applied) {
      element.removeAttribute("inert");
    }
  };
}
