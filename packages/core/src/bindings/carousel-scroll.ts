// The DOM half of the scrolling carousel: it measures the slides into pages,
// moves the viewport, rotates a looping track, runs the rotation timer, and
// handles the viewport's keys and the indicators.
//
// The viewport scrolls natively, and CSS scroll snap pages a finger, a wheel
// or a scrollbar. Everything the carousel moves itself (a mouse or pen drag,
// the parts, keys, a controller) springs the scroll position, with snapping
// off until it rests on a page. Past either end a drag stretches the content
// with a rubber band on its `translate`, since a scroll position can't leave
// its range.
//
// A looping track rotates its slides with CSS `order`, at rest and whenever a
// move would run out of slides, so the current page has slides on both sides.
// Nothing moves in the document, so focus and the reading order stay put.
//
// @internal — the scrolling carousel primitive's DOM binding.

import { solveSpring } from "@bevelo/motion";
import type { SpringSolution } from "@bevelo/motion";
import { trackInputModality } from "../foundation/focus/focus-visible";
import type {
  CarouselPageChangeReason,
  CarouselPlayingChangeReason,
  PrimitiveCarouselScrollOptions,
  PrimitiveCarouselScrollState,
} from "../primitives/carousel-scroll";
import {
  canLoop,
  carouselPages,
  isSlideInView,
  loopPages,
  loopRotation,
  measureTrack,
  nearestPage,
  rubberBand,
  stepPage,
} from "../primitives/carousel-scroll-logic";
import type { CarouselPage, CarouselSlideBox, CarouselTrack, CarouselView } from "../primitives/carousel-scroll-logic";

declare const process: { readonly env: { readonly NODE_ENV?: string } };

type State = PrimitiveCarouselScrollState;

/** What the engine needs from its primitive. */
export interface CarouselEngineHost {
  readonly get: () => State;
  readonly set: (next: Partial<State>) => void;
  readonly options: () => PrimitiveCarouselScrollOptions;
  readonly subscribe: (listener: () => void) => () => void;
  readonly emitComplete: (page: number) => void;
  readonly go: (page: number, reason: CarouselPageChangeReason, event?: unknown, by?: 1 | -1) => boolean;
  readonly setPlaying: (playing: boolean, reason: CarouselPlayingChangeReason, event?: unknown) => boolean;
  /** The step being followed, while a page change is applied. */
  readonly heading: () => 1 | -1 | undefined;
}

export interface CarouselEngine {
  bindRoot(el: HTMLElement): () => void;
  bindViewport(el: HTMLElement): () => void;
  bindContent(el: HTMLElement): () => void;
  bindItem(el: HTMLElement): () => void;
  bindIndicator(el: HTMLElement, page: () => number): () => void;
  onViewportKeyDown(event: KeyboardEvent): void;
  onIndicatorKeyDown(event: KeyboardEvent): void;
  pressIndicator(event: Event, page: number): void;
  /** Reads the text direction again, and measures when it turned. Returns whether it's right to left. */
  followDirection(): boolean;
  /** Moves to the current page after this task, for a change that was refused. */
  followLater(): void;
  progress(): number;
  destroy(): void;
}

/** Why rotation is paused for now. None of these changes `playing`. */
type Pause = "hover" | "hidden" | "offscreen" | "touch" | "drag";

// Never a drag: typing, picking and sliding belong to the control.
const NO_DRAG = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [data-carousel-no-drag]';

// Elements inside a slide that keep the arrow keys: fields move their caret,
// and composite widgets move between their items.
const KEEPS_ARROWS =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="spinbutton"], [role="listbox"], [role="grid"], [role="tablist"], [role="menu"], [role="menubar"], [role="radiogroup"], [role="tree"], [role="toolbar"]';

const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** How far a press travels before it's a drag. */
const DRAG_SLOP = 5;
/** No scroll for this long, with no finger down, is rest where `scrollend` isn't supported. */
const REST_TIMEOUT = 120;
/** How far a release coasts per px/ms of velocity before it picks a page. */
const PROJECTION = 120;
/** The release velocity a spring starts with, at most, in px/s. */
const MAX_RELEASE_VELOCITY = 4000;
/** The samples a release velocity is read from, in ms. */
const VELOCITY_WINDOW = 100;
const SPRING = { stiffness: 260, damping: 2 * Math.sqrt(260), mass: 1 } as const;

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

const documentOrder = (a: Element, b: Element): number =>
  a === b ? 0 : a.compareDocumentPosition(b) & 4 /* DOCUMENT_POSITION_FOLLOWING */ ? -1 : 1;

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function samePages(a: readonly (readonly number[])[], b: readonly (readonly number[])[]): boolean {
  return a.length === b.length && a.every((page, index) => sameNumbers(page, b[index] ?? []));
}

function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function listen<K extends keyof HTMLElementEventMap>(
  target: EventTarget,
  type: K | string,
  listener: (event: HTMLElementEventMap[K]) => void,
  options?: AddEventListenerOptions,
): () => void {
  target.addEventListener(type, listener as EventListener, options);
  return () => target.removeEventListener(type, listener as EventListener, options);
}

/** Cancels the click a drag's release would cause on what the press started on. */
function swallowNextClick(doc: Document): void {
  const swallow = (event: Event): void => {
    event.preventDefault();
    event.stopPropagation();
    off();
  };
  const off = (): void => doc.removeEventListener("click", swallow, true);
  doc.addEventListener("click", swallow, true);
  setTimeout(off, 0);
}

const enforced = new WeakSet<Document | ShadowRoot>();

// A hidden part shows again when a class sets `display`, like controls laid
// out in a row. One rule per document, in a low cascade layer but important,
// so the attribute wins over author classes the way it means.
function enforceHidden(root: Node): void {
  const scope = root as Document | ShadowRoot;
  const view = root.ownerDocument?.defaultView ?? (root as Document).defaultView;
  const Sheet = view?.CSSStyleSheet;
  if (scope.adoptedStyleSheets === undefined || Sheet === undefined || enforced.has(scope)) return;
  enforced.add(scope);
  const sheet = new Sheet();
  try {
    sheet.insertRule(
      '@layer bevelo { :where([data-slot^="carousel"][hidden]:not([hidden="until-found"])) { display: none !important } }',
    );
  } catch {
    return;
  }
  scope.adoptedStyleSheets = [...scope.adoptedStyleSheets, sheet];
}

export function createCarouselEngine(host: CarouselEngineHost): CarouselEngine {
  const { get, set } = host;

  let root: HTMLElement | undefined;
  let viewport: HTMLElement | undefined;
  let content: HTMLElement | undefined;
  const items = new Set<HTMLElement>();
  const indicators = new Map<HTMLElement, () => number>();

  // The measured layout.
  let layout: CarouselPage[] = [];
  // Page indexes in the order they rest along the axis, which a looping track rotates.
  let visual: number[] = [];
  let boxes: CarouselSlideBox[] = [];
  let slideEls: HTMLElement[] = [];
  let view: CarouselView = { snapport: 0, paddingStart: 0, maxScroll: 0, align: "start", slidesPerPage: 1 };
  let maxScroll = 0;
  let viewportSize = 0;
  let measured = false;
  let measureQueued = false;
  let isRtl = false;
  let resizeObserver: ResizeObserver | undefined;
  let snapAreas = false;
  let destroyed = false;

  // The seamless loop.
  let track: CarouselTrack | null = null;
  let firstEl: HTMLElement | null = null;
  let ordered = false;
  let rotating = false;
  let unsupported = false;
  let warned = false;

  // Motion.
  let spring: { frame: number; start: number; solver: SpringSolution; offset: number; to: number; duration: number } | null = null;
  let overshoot = 0;
  let written: number | null = null;
  let snapping = true;
  let touching = false;
  let touched = false;
  let userScrolled = false;
  let restMissed = false;
  let restTimer: ReturnType<typeof setTimeout> | undefined;
  let lastScrollEvent: Event | undefined;
  let held: { readonly heading: 1 | -1 | undefined } | undefined;
  let press:
    | {
        readonly id: number;
        readonly x: number;
        readonly y: number;
        readonly startPosition: number;
        readonly caught: boolean;
        active: boolean;
        slop: number;
        raw: number;
        samples: { t: number; p: number }[];
        readonly offs: (() => void)[];
      }
    | undefined;
  let viewportDetach: (() => void) | undefined;

  // Rotation.
  const pauses = new Set<Pause>();
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let remaining = 0;
  let startedAt = 0;

  const vertical = (): boolean => get().orientation === "vertical";

  // ---------------------------------------------------------------------------
  // Direction and position
  // ---------------------------------------------------------------------------

  const readDirection = (): boolean => {
    const el = viewport ?? root;
    isRtl = el !== undefined && getComputedStyle(el).direction === "rtl";
    return isRtl;
  };

  const turned = (): boolean => {
    const el = viewport ?? root;
    return measured && el !== undefined && isRtl !== (getComputedStyle(el).direction === "rtl");
  };

  function followDirection(): boolean {
    if (turned()) measure();
    return isRtl;
  }

  function position(): number {
    if (viewport === undefined) return 0;
    if (vertical()) return viewport.scrollTop;
    return isRtl ? -viewport.scrollLeft : viewport.scrollLeft;
  }

  const shown = (): number => position() + overshoot;

  // ---------------------------------------------------------------------------
  // Measuring
  // ---------------------------------------------------------------------------

  function slides(): HTMLElement[] {
    return [...items].filter((el) => el.isConnected).sort(documentOrder);
  }

  function queueMeasure(): void {
    if (measureQueued) return;
    measureQueued = true;
    queueMicrotask(measure);
  }

  function readLayout(el: HTMLElement, els: readonly HTMLElement[]) {
    const isVertical = vertical();
    const style = getComputedStyle(el);
    const size = isVertical ? el.clientHeight : el.clientWidth;
    const frame = el.getBoundingClientRect();
    const at = position();
    // The rubber band's translate moves the slides; their place is without it.
    const stretch = overshoot;
    const px = (value: string): number => parseFloat(value) || 0;
    return {
      boxes: els.map((slide): CarouselSlideBox => {
        const box = slide.getBoundingClientRect();
        if (isVertical) {
          return { start: box.top - frame.top - el.clientTop + at + stretch, size: box.height };
        }
        const start = isRtl ? frame.right - el.clientLeft - box.right : box.left - frame.left - el.clientLeft;
        return { start: start + at + stretch, size: box.width };
      }),
      size,
      maxScroll: Math.max(0, (isVertical ? el.scrollHeight : el.scrollWidth) - size),
      paddingStart: px(isVertical ? style.scrollPaddingTop : isRtl ? style.scrollPaddingRight : style.scrollPaddingLeft),
      paddingEnd: px(isVertical ? style.scrollPaddingBottom : isRtl ? style.scrollPaddingLeft : style.scrollPaddingRight),
    };
  }

  function measure(): void {
    measureQueued = false;
    if (destroyed || viewport === undefined || !viewport.isConnected || get().disabled) return;
    const els = slides();
    for (const el of els) resizeObserver?.observe(el);
    readDirection();
    const first = prepareLoop(els, get().loop && els.length > 1);
    const read = readLayout(viewport, els);
    applyLayout(els, read, first);
    // A rotation that didn't hold lays the slides out in their own order again.
    if (first !== undefined && first > 0 && track === null) {
      measure();
      return;
    }
    writeSnapAreas(els);
    recenter();
  }

  function applyLayout(els: HTMLElement[], read: ReturnType<typeof readLayout>, first: number | undefined): void {
    viewportSize = read.size;
    maxScroll = read.maxScroll;
    boxes = read.boxes;
    slideEls = els;
    const state = get();
    view = {
      snapport: read.size - read.paddingStart - read.paddingEnd,
      paddingStart: read.paddingStart,
      maxScroll: read.maxScroll,
      align: state.align,
      slidesPerPage: state.slidesPerPage,
    };
    track = null;
    if (first !== undefined) {
      const measuredTrack = measureTrack(boxes, first);
      if (first > 0 && measuredTrack === null) {
        unsupported = true;
        warnRewind("the content doesn't lay its slides out by CSS `order`.");
      } else if (measuredTrack !== null && !canLoop(measuredTrack, view)) {
        warnRewind("it needs a page of slides to either side of the current one. Add slides, or show fewer to a page.");
      } else {
        track = measuredTrack;
      }
      if (track === null && first > 0) firstEl = null;
    }
    layout = track === null ? carouselPages(boxes, view) : loopPages(track, view, first ?? 0);
    visual = layout.map((_, index) => index).sort((a, b) => (layout[a]?.position ?? 0) - (layout[b]?.position ?? 0));
    const pages = layout.map((page) => page.slides);
    const pageCount = layout.length > 0 ? layout.length : null;
    if (pageCount !== state.pageCount || !samePages(pages, state.pages)) {
      set({ pageCount, pages });
    }
    const page = get().page;
    if (layout.length > 0 && page > layout.length) {
      // The first measure picks a default, which is not a change.
      if (measured) {
        host.go(layout.length, "content-resize");
      } else {
        set({ page: layout.length });
      }
    }
    measured = layout.length > 0;
    // A rotation keeps the slides in view, and moves the scroll position itself.
    if (rotating) return;
    followPage(false);
    updateInView();
  }

  function warnRewind(why: string): void {
    if (warned || !isDevelopment()) return;
    warned = true;
    console.warn("Carousel: `loop` can't go round seamlessly, so Next on the last page scrolls back to the first: " + why);
  }

  // Groups snap at their first slide, with a scroll margin that lines the group
  // up. With one slide to a page every slide snaps by `align`, which the
  // slide's own style says.
  function writeSnapAreas(els: readonly HTMLElement[]): void {
    const isVertical = vertical();
    const margin = isVertical ? "scroll-margin-block-start" : "scroll-margin-inline-start";
    const cross = isVertical ? "scroll-margin-inline-start" : "scroll-margin-block-start";
    if (get().slidesPerPage === 1) {
      if (snapAreas) clearSnapAreas(els, get().align);
      return;
    }
    snapAreas = true;
    const leaders = new Map(layout.map((page) => [page.leader, page.margin]));
    els.forEach((el, index) => {
      el.style.removeProperty(cross);
      const leading = leaders.get(index);
      if (leading === undefined) {
        el.style.setProperty("scroll-snap-align", "none");
        el.style.removeProperty(margin);
        return;
      }
      el.style.setProperty("scroll-snap-align", "start");
      el.style.setProperty(margin, String(Math.round(leading * 100) / 100) + "px");
    });
  }

  function clearSnapAreas(els: readonly HTMLElement[], align: string | undefined): void {
    snapAreas = false;
    for (const el of els) {
      if (align === undefined) {
        el.style.removeProperty("scroll-snap-align");
      } else {
        el.style.setProperty("scroll-snap-align", align);
      }
      el.style.removeProperty("scroll-margin-block-start");
      el.style.removeProperty("scroll-margin-inline-start");
    }
  }

  // ---------------------------------------------------------------------------
  // The seamless loop
  // ---------------------------------------------------------------------------

  const firstIndex = (els: readonly HTMLElement[]): number => (firstEl === null ? 0 : Math.max(0, els.indexOf(firstEl)));

  function clearOrder(els: readonly HTMLElement[]): void {
    for (const el of els) el.style.removeProperty("order");
    ordered = false;
  }

  // Writes the slides' order for the current rotation before a measure, and
  // returns the slide shown first, or undefined when it doesn't loop.
  function prepareLoop(els: readonly HTMLElement[], loops: boolean): number | undefined {
    if (!loops || unsupported) {
      firstEl = null;
      if (ordered) clearOrder(els);
      return undefined;
    }
    const first = firstIndex(els);
    if (first > 0) {
      els.forEach((el, index) => {
        const order = (index - first + els.length) % els.length;
        if (order === 0) {
          el.style.removeProperty("order");
        } else {
          el.style.order = String(order);
        }
      });
      ordered = true;
    } else if (ordered) {
      clearOrder(els);
    }
    return first;
  }

  function rotate(to?: { readonly page: number; readonly heading: 1 | -1 }, lazy = false): boolean {
    if (track === null || viewport === undefined || isHeld()) return true;
    const first = firstIndex(slideEls);
    const at = position();
    const pick = loopRotation(track, view, { position: at, first }, to, lazy);
    if (pick === null || pick.first === first) return pick !== null;
    const want = slideEls[pick.first] ?? null;
    firstEl = want;
    rotating = true;
    try {
      measure();
    } finally {
      rotating = false;
    }
    // The slides didn't follow the order, and the measure reset it.
    if (firstEl !== want) return true;
    if (spring !== null) {
      spring.to += pick.delta;
      spring.offset += pick.delta;
    }
    write(at + pick.delta);
    return true;
  }

  // Rotates, if it must, so the page at `index` lies ahead the way the
  // carousel heads. Returns false when no rotation fits from here.
  function rotateToward(index: number, heading: 1 | -1 | undefined): boolean {
    const page = layout[index];
    if (track === null || page === undefined) return true;
    const at = position();
    const ahead = (index - nearestPage(layout, at) + layout.length) % layout.length;
    const way = heading ?? (ahead === 0 ? Math.sign(page.position - at) : ahead <= layout.length / 2 ? 1 : -1);
    return rotate({ page: index, heading: way < 0 ? -1 : 1 }, true);
  }

  // Rotates at rest, so the current page sits mid-track.
  function recenter(): void {
    if (track !== null && !rotating && !isMoving()) rotate();
  }

  // ---------------------------------------------------------------------------
  // Moving
  // ---------------------------------------------------------------------------

  function setSnapping(on: boolean): void {
    if (viewport === undefined) return;
    const state = get();
    snapping = on;
    viewport.style.setProperty(
      "scroll-snap-type",
      on && !state.dragFree ? (state.orientation === "vertical" ? "y" : "x") + " mandatory" : "none",
    );
  }

  // Shows `target`: the scroll position within range, and the rest as a stretch.
  function write(target: number): void {
    if (viewport === undefined) return;
    const scroll = clamp(target, 0, maxScroll);
    written = scroll;
    if (vertical()) {
      viewport.scrollTop = scroll;
    } else {
      viewport.scrollLeft = isRtl ? -scroll : scroll;
    }
    writeOvershoot(target - scroll);
    afterScroll();
  }

  function writeOvershoot(amount: number): void {
    if (content === undefined || (amount === 0 && overshoot === 0)) return;
    overshoot = amount;
    if (amount === 0) {
      content.style.removeProperty("translate");
      return;
    }
    const offset = String(Math.round(-amount * (isRtl && !vertical() ? -1 : 1) * 100) / 100) + "px";
    content.style.translate = vertical() ? "0 " + offset : offset + " 0";
  }

  function springVelocity(): number {
    if (spring === null) return 0;
    return spring.solver.velocityAt(Math.max(0, performance.now() - spring.start) / 1000);
  }

  function stopSpring(): void {
    if (spring !== null) cancelAnimationFrame(spring.frame);
    spring = null;
  }

  function startSpring(from: number, to: number, velocity: number): void {
    stopSpring();
    if ((Math.abs(to - from) < 0.5 && Math.abs(velocity) < 10) || prefersReducedMotion()) {
      write(to);
      finishSpring();
      return;
    }
    setSnapping(false);
    const solver = solveSpring({ ...SPRING, from, to, velocity });
    const running = { frame: 0, start: performance.now(), solver, offset: 0, to, duration: solver.duration(0.2) * 1000 };
    const step = (now: number): void => {
      if (spring !== running) return;
      const elapsed = now - running.start;
      if (elapsed >= running.duration) {
        write(running.to);
        finishSpring();
        return;
      }
      write(running.solver.at(Math.max(0, elapsed) / 1000) + running.offset);
      running.frame = requestAnimationFrame(step);
    };
    spring = running;
    running.frame = requestAnimationFrame(step);
  }

  function finishSpring(): void {
    spring = null;
    const at = position();
    if (!get().dragFree || layout.some((page) => Math.abs(page.position - at) < 1)) setSnapping(true);
    if (!get().dragFree) followPage();
    rested();
  }

  const isHeld = (): boolean => touching || userScrolled || press !== undefined;
  const isMoving = (): boolean => isHeld() || spring !== null;

  // Moves to a scroll position: springs there from wherever it is, or jumps without `animate`.
  function moveTo(target: number, animate: boolean): void {
    if (viewport === undefined || touching || press !== undefined) return;
    if (!animate) {
      stopSpring();
      write(target);
      setSnapping(true);
      return;
    }
    if (spring !== null && Math.abs(spring.to - target) < 0.5) return;
    startSpring(shown(), target, springVelocity());
  }

  // Scrolls to the current page, if the viewport isn't there. A spring on its
  // way somewhere else turns toward it; the user's own scroll settles later.
  function followPage(animate = true): void {
    if (rotating || viewport === undefined || !measured || isHeld() || (!animate && spring !== null)) return;
    const heading = held?.heading ?? host.heading();
    held = undefined;
    headToward(get().page - 1, heading, animate);
  }

  function followHeld(): void {
    const step = held;
    if (step === undefined || followingHeld || isHeld()) return;
    followingHeld = true;
    try {
      held = undefined;
      headToward(get().page - 1, step.heading, true);
    } finally {
      followingHeld = false;
    }
  }
  let followingHeld = false;

  function pagePosition(index: number): number {
    return clamp(layout[index]?.position ?? 0, 0, maxScroll);
  }

  function headToward(index: number, heading: 1 | -1 | undefined, animate: boolean): void {
    if (layout[index] === undefined) return;
    if (animate && !rotateToward(index, heading)) {
      // A step the slides can't turn for yet, pressed again before the last
      // one lands, waits while the spring goes on rather than heading back.
      if (spring !== null) {
        held = { heading };
        return;
      }
      // At rest, a page out of reach is gone to a page at a time.
      const way = heading ?? 1;
      const next = (nearestPage(layout, position()) + way + layout.length) % layout.length;
      if (next !== index && rotateToward(next, way)) {
        held = { heading: way };
        moveTo(pagePosition(next), true);
      }
      return;
    }
    const target = pagePosition(index);
    if (Math.abs(shown() - target) >= 1 || !snapping || (spring !== null && Math.abs(spring.to - target) >= 0.5)) {
      moveTo(target, animate);
    }
  }

  // The slides came to rest: a looping track recenters, and the page is complete.
  function rested(): void {
    if (isMoving()) return;
    recenter();
    host.emitComplete(get().page);
  }

  function afterScroll(): void {
    updateInView();
    if (held !== undefined) queueMicrotask(followHeld);
  }

  function onScroll(event: Event): void {
    const at = position();
    const own = written !== null && Math.abs(at - written) < 1;
    written = null;
    if (own || spring !== null || press?.active === true) {
      if (!own) afterScroll();
      return;
    }
    userScrolled = true;
    lastScrollEvent = event;
    afterScroll();
    if (viewport !== undefined && "onscrollend" in viewport) return;
    clearTimeout(restTimer);
    restTimer = setTimeout(() => onRest(event), REST_TIMEOUT);
  }

  function onRest(event?: Event): void {
    if (spring !== null || press?.active === true || !userScrolled) return;
    // The browser's scroll can end before the page hears the finger lift.
    if (touching) {
      restMissed = true;
      return;
    }
    userScrolled = false;
    const touch = touched;
    touched = false;
    followDirection();
    updateInView();
    const index = nearestPage(layout, position());
    if (index === -1) return;
    if (index + 1 !== get().page) host.go(index + 1, touch ? "swipe" : "scroll", event ?? lastScrollEvent);
    if (!get().dragFree) followPage();
    rested();
  }

  // ---------------------------------------------------------------------------
  // What shows
  // ---------------------------------------------------------------------------

  function updateInView(): void {
    if (!measured || viewport === undefined) return;
    const at = position();
    const inView: number[] = [];
    boxes.forEach((box, index) => {
      if (isSlideInView(box, at, viewportSize)) inView.push(index);
    });
    if (!sameNumbers(inView, get().inView)) {
      set({ inView });
      updateTabStop();
    }
    writeProgress(at);
    writeItemProgress(at);
  }

  // Content that can't take focus still needs a tab stop to scroll by keyboard.
  let ownTabStop = false;
  function updateTabStop(): void {
    if (viewport === undefined) return;
    if (!ownTabStop && viewport.hasAttribute("tabindex")) return;
    const reachable = [...viewport.querySelectorAll<HTMLElement>(TABBABLE)].some((el) => el.closest("[inert]") === null);
    if (reachable) {
      if (ownTabStop) viewport.removeAttribute("tabindex");
      ownTabStop = false;
    } else {
      viewport.setAttribute("tabindex", "0");
      ownTabStop = true;
    }
  }

  function progress(): number {
    if (viewport === undefined || layout.length === 0) return 0;
    const at = position();
    if (track === null) return maxScroll > 0 ? clamp(at / maxScroll, 0, 1) : 0;
    let step = 0;
    while (step < visual.length - 1 && (layout[visual[step + 1] ?? 0]?.position ?? 0) <= at + 0.5) step += 1;
    const from = layout[visual[step] ?? 0]?.position ?? 0;
    const to = step < visual.length - 1 ? layout[visual[step + 1] ?? 0]?.position ?? from : from;
    const fraction = to > from ? clamp((at - from) / (to - from), 0, 1) : 0;
    return (((visual[step] ?? 0) + fraction) / layout.length) % 1;
  }

  // `--carousel-progress` on the root, for progress bars in CSS.
  let writtenProgress = -1;
  function writeProgress(_at: number): void {
    if (root === undefined) return;
    const value = Math.round(progress() * 10000);
    if (value === writtenProgress) return;
    writtenProgress = value;
    root.style.setProperty("--carousel-progress", (value / 10000).toFixed(4));
  }

  // `--carousel-item-progress` on each slide: how far it is from rest, -1 to 1.
  const writtenItemProgress = new WeakMap<HTMLElement, number>();
  function writeItemProgress(at: number): void {
    visual.forEach((index, step) => {
      const page = layout[index];
      if (page === undefined) return;
      const before = layout[visual[step - 1] ?? -1]?.position;
      const after = layout[visual[step + 1] ?? -1]?.position;
      const gapBefore = before === undefined ? undefined : page.position - before;
      const gapAfter = after === undefined ? undefined : after - page.position;
      const span = (page.position > at ? gapBefore ?? gapAfter : gapAfter ?? gapBefore) || viewportSize;
      const value = span > 0 ? Math.round(clamp((page.position - at) / span, -1, 1) * 10000) : 0;
      for (const slide of page.slides) {
        const el = slideEls[slide];
        if (el === undefined || writtenItemProgress.get(el) === value) continue;
        writtenItemProgress.set(el, value);
        el.style.setProperty("--carousel-item-progress", (value / 10000).toFixed(4));
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Pointer, touch and clicks on the viewport
  // ---------------------------------------------------------------------------

  function velocityOf(samples: readonly { t: number; p: number }[]): number {
    const last = samples[samples.length - 1];
    if (last === undefined) return 0;
    const recent = samples.filter((sample) => last.t - sample.t <= VELOCITY_WINDOW);
    const first = recent[0] ?? last;
    const dt = last.t - first.t;
    return dt > 0 ? (last.p - first.p) / dt : 0;
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.pointerType === "touch" || event.button !== 0 || press !== undefined || viewport === undefined) return;
    if (!get().drag || (event.target instanceof Element && event.target.closest(NO_DRAG) !== null)) return;
    followDirection();
    const caught = spring !== null;
    stopSpring();
    const doc = viewport.ownerDocument;
    const start = shown();
    press = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startPosition: start,
      caught,
      active: false,
      slop: 0,
      raw: start,
      samples: [{ t: event.timeStamp, p: start }],
      offs: [
        listen(doc, "pointermove", (move) => onPointerMove(move as PointerEvent), { capture: true }),
        listen(doc, "pointerup", (up) => onPointerUp(up as PointerEvent), { capture: true }),
        listen(doc, "pointercancel", (up) => onPointerUp(up as PointerEvent), { capture: true }),
      ],
    };
    // A press that starts selecting text would scroll the viewport with the selection.
    viewport.style.userSelect = "none";
  }

  function endPress(): void {
    const ended = press;
    press = undefined;
    ended?.offs.forEach((off) => off());
    viewport?.style.removeProperty("user-select");
  }

  function onPointerMove(event: PointerEvent): void {
    const current = press;
    if (current === undefined || event.pointerId !== current.id || viewport === undefined) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    const along = vertical() ? dy : isRtl ? -dx : dx;
    const across = vertical() ? dx : dy;
    if (!current.active) {
      if (Math.abs(along) < DRAG_SLOP && Math.abs(across) < DRAG_SLOP) return;
      if (Math.abs(across) > Math.abs(along)) {
        const caught = current.caught;
        endPress();
        if (caught) followPage();
        return;
      }
      current.active = true;
      current.slop = Math.sign(along) * DRAG_SLOP;
      set({ dragging: true });
      setPause("drag", true);
      viewport.ownerDocument.getSelection()?.removeAllRanges();
      try {
        viewport.setPointerCapture(event.pointerId);
      } catch {
        // A synthetic event has no active pointer to capture.
      }
      setSnapping(false);
    }
    const raw = current.startPosition - (along - current.slop);
    current.raw = raw;
    current.samples.push({ t: event.timeStamp, p: raw });
    if (current.samples.length > 32) current.samples.shift();
    const inRange = clamp(raw, 0, maxScroll);
    write(inRange + rubberBand(raw - inRange, viewportSize));
  }

  function onPointerUp(event: PointerEvent): void {
    const current = press;
    if (current === undefined || event.pointerId !== current.id || viewport === undefined) return;
    endPress();
    if (!current.active) {
      if (current.caught) followPage();
      return;
    }
    set({ dragging: false });
    setPause("drag", false);
    swallowNextClick(viewport.ownerDocument);
    const velocity = event.type === "pointercancel" ? 0 : velocityOf(current.samples);
    release(current.raw, current.startPosition, velocity, event);
  }

  // A drag's release springs to the page the projection picks: one page from
  // where it started, unless `skipSnaps`, or wherever it coasts with `dragFree`.
  function release(raw: number, startPosition: number, velocity: number, event: Event): void {
    const springVelocity = clamp(velocity * 1000, -MAX_RELEASE_VELOCITY, MAX_RELEASE_VELOCITY);
    const projected = raw + velocity * PROJECTION;
    if (get().dragFree) {
      const target = clamp(projected, 0, maxScroll);
      startSpring(shown(), target, springVelocity);
      const index = nearestPage(layout, target);
      if (index !== -1) host.go(index + 1, "swipe", event);
      return;
    }
    const positions = visual.map((index) => ({ position: clamp(layout[index]?.position ?? 0, 0, maxScroll) }));
    const from = nearestPage(positions, startPosition);
    let to = nearestPage(positions, projected);
    if (from === -1 || to === -1) return;
    if (!get().skipSnaps) to = clamp(to, from - 1, from + 1);
    const index = visual[to] ?? 0;
    startSpring(shown(), positions[to]?.position ?? 0, springVelocity);
    host.go(index + 1, "swipe", event, to > from ? 1 : to < from ? -1 : undefined);
  }

  function onTouchStart(): void {
    touching = true;
    touched = true;
    restMissed = false;
    setPause("touch", true);
    // A finger catches a spring where it is; the gesture's rest settles it on a page.
    if (spring !== null) {
      stopSpring();
      userScrolled = true;
    }
  }

  function onTouchEnd(): void {
    touching = false;
    setPause("touch", false);
    if (restMissed) {
      restMissed = false;
      onRest();
    }
  }

  // An inert slide peeking in at the edge can't take the click, which lands on
  // the content or the viewport, so the slide under the pointer is found by its box.
  function pressSlide(event: MouseEvent): void {
    if (event.defaultPrevented || (event.target !== content && event.target !== viewport) || viewport === undefined) return;
    const els = slides();
    const hit = els.findIndex((el) => {
      const box = el.getBoundingClientRect();
      return event.clientX >= box.left && event.clientX < box.right && event.clientY >= box.top && event.clientY < box.bottom;
    });
    const el = els[hit];
    const page = get().pages.findIndex((slidesOfPage) => slidesOfPage.includes(hit));
    if (el === undefined || page === -1) return;
    const box = el.getBoundingClientRect();
    const frame = viewport.getBoundingClientRect();
    const ahead = vertical()
      ? box.top + box.bottom > frame.top + frame.bottom
      : box.left + box.right > frame.left + frame.right !== isRtl;
    host.go(page + 1, "item-press", event, ahead ? 1 : -1);
  }

  function attachViewport(el: HTMLElement): () => void {
    const offs: (() => void)[] = [
      listen(el, "scroll", onScroll, { passive: true }),
      listen(el, "scrollend", (event) => onRest(event)),
      listen(el, "touchstart", onTouchStart, { passive: true }),
      listen(el, "touchend", onTouchEnd, { passive: true }),
      listen(el, "touchcancel", onTouchEnd, { passive: true }),
      listen(el, "pointerdown", (event) => onPointerDown(event as PointerEvent)),
      listen(el, "click", (event) => pressSlide(event as MouseEvent)),
      // A dragged image or link would start the browser's drag and drop instead.
      listen(el, "dragstart", (event) => {
        if (get().drag) event.preventDefault();
      }),
    ];
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(queueMeasure);
      observer.observe(el);
      for (const item of items) observer.observe(item);
      resizeObserver = observer;
      offs.push(() => {
        observer.disconnect();
        if (resizeObserver === observer) resizeObserver = undefined;
      });
    }
    measured = false;
    snapping = true;
    queueMeasure();
    return () => {
      offs.forEach((off) => off());
      stopSpring();
      endPress();
      clearTimeout(restTimer);
      if (get().dragging) set({ dragging: false });
      setPause("drag", false);
      setPause("touch", false);
      touching = false;
      userScrolled = false;
      writeOvershoot(0);
      firstEl = null;
      unsupported = false;
      clearOrder(slides());
      measured = false;
    };
  }

  // Turned off, the parts lose what the engine wrote on them.
  function clearWritten(): void {
    const els = slides();
    for (const el of els) {
      el.style.removeProperty("--carousel-item-progress");
      writtenItemProgress.delete(el);
    }
    if (snapAreas) clearSnapAreas(els, undefined);
    if (viewport !== undefined) {
      if (ownTabStop) viewport.removeAttribute("tabindex");
      viewport.style.removeProperty("scroll-snap-type");
    }
    ownTabStop = false;
    root?.style.removeProperty("--carousel-progress");
    writtenProgress = -1;
    layout = [];
    visual = [];
    boxes = [];
  }

  // ---------------------------------------------------------------------------
  // Rotation
  // ---------------------------------------------------------------------------

  const isPaused = (): boolean => running && pauses.size > 0;
  const interval = (): number => Math.max(0, get().interval);

  function arm(): void {
    clearTimeout(timer);
    timer = undefined;
    if (!running || pauses.size > 0) return;
    startedAt = performance.now();
    timer = setTimeout(tick, remaining);
  }

  function tick(): void {
    timer = undefined;
    remaining = interval();
    const { page, pageCount } = get();
    // Rotation always wraps, whatever `loop` says about the buttons.
    if (pageCount !== null) host.go(stepPage(page, 1, pageCount, true), "timeout", undefined, 1);
    arm();
  }

  function setPause(cause: Pause, paused: boolean): void {
    if (paused === pauses.has(cause)) return;
    const was = isPaused();
    if (paused) {
      // Keep what's left of this page's time.
      if (pauses.size === 0 && running && timer !== undefined) {
        remaining = Math.max(0, remaining - (performance.now() - startedAt));
      }
      pauses.add(cause);
      clearTimeout(timer);
      timer = undefined;
    } else {
      pauses.delete(cause);
      arm();
    }
    if (isPaused() !== was) set({ paused: isPaused() });
  }

  function setRunning(value: boolean): void {
    if (value === running) return;
    const was = isPaused();
    running = value;
    remaining = interval();
    arm();
    if (isPaused() !== was) set({ paused: isPaused() });
  }

  function writeInterval(): void {
    root?.style.setProperty("--carousel-interval", String(get().interval) + "ms");
  }

  // ---------------------------------------------------------------------------
  // State changes from any source
  // ---------------------------------------------------------------------------

  let previous = get();
  const unsubscribe = host.subscribe(() => {
    const state = get();
    const before = previous;
    previous = state;
    if (state.disabled !== before.disabled) {
      queueMicrotask(() => {
        if (destroyed) return;
        setRunning(get().playing && !get().disabled && root !== undefined);
        if (get().disabled) {
          setPause("touch", false);
          setPause("drag", false);
        }
      });
      if (state.disabled) {
        viewportDetach?.();
        viewportDetach = undefined;
        clearWritten();
      } else if (viewport !== undefined && viewportDetach === undefined) {
        viewportDetach = attachViewport(viewport);
      }
    } else if (state.playing !== before.playing) {
      setRunning(state.playing && !state.disabled && root !== undefined);
    }
    if (state.interval !== before.interval) writeInterval();
    if (state.page !== before.page) {
      remaining = interval();
      arm();
      if (turned()) {
        queueMeasure();
      } else {
        followPage();
      }
    }
    if (
      state.slidesPerPage !== before.slidesPerPage ||
      state.align !== before.align ||
      state.orientation !== before.orientation ||
      state.loop !== before.loop
    ) {
      queueMeasure();
    }
  });

  // ---------------------------------------------------------------------------
  // Keys and indicators
  // ---------------------------------------------------------------------------

  function onViewportKeyDown(event: KeyboardEvent): void {
    if (get().disabled || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target as Element;
    if (target.closest(KEEPS_ARROWS) !== null) return;
    const { page, pageCount, loop } = get();
    if (pageCount === null) return;
    const rtl = followDirection();
    const isVertical = vertical();
    const forward = isVertical ? "ArrowDown" : rtl ? "ArrowLeft" : "ArrowRight";
    const backward = isVertical ? "ArrowUp" : rtl ? "ArrowRight" : "ArrowLeft";
    let next: number;
    let by: 1 | -1 | undefined;
    if (event.key === forward) {
      next = stepPage(page, 1, pageCount, loop);
      by = 1;
    } else if (event.key === backward) {
      next = stepPage(page, -1, pageCount, loop);
      by = -1;
    } else if (event.key === "Home") {
      next = 1;
    } else if (event.key === "End") {
      next = pageCount;
    } else {
      return;
    }
    event.preventDefault();
    const els = slides();
    const from = els.findIndex((el) => el.contains(target));
    if (!host.go(next, "list-navigation", event, by) || from === -1) return;
    // Focus was in a slide that's leaving: it moves to the page that came in.
    const first = get().pages[get().page - 1]?.[0];
    const el = first === undefined ? undefined : els[first];
    if (first === undefined || first === from || el === undefined) return;
    if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
    // It's still out of view, so inert, until the viewport gets there. Holding
    // focus keeps it live.
    set({ focused: first });
    el.focus({ preventScroll: true });
  }

  function sortedIndicators(): HTMLElement[] {
    return [...indicators.keys()].filter((el) => el.isConnected).sort(documentOrder);
  }

  function onIndicatorKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const all = sortedIndicators();
    const from = all.find((el) => el.contains(event.target as Node));
    if (from === undefined) return;
    const list = all.filter((el) => !el.hidden);
    const at = list.indexOf(from);
    const rtl = (from.closest("[dir]")?.getAttribute("dir") ?? "").toLowerCase() === "rtl";
    let index: number;
    if (event.key === "Home") {
      index = 0;
    } else if (event.key === "End") {
      index = list.length - 1;
    } else if (event.key === "ArrowDown" || event.key === (rtl ? "ArrowLeft" : "ArrowRight")) {
      index = (at + 1) % list.length;
    } else if (event.key === "ArrowUp" || event.key === (rtl ? "ArrowRight" : "ArrowLeft")) {
      index = (at - 1 + list.length) % list.length;
    } else {
      return;
    }
    event.preventDefault();
    const next = list[index];
    if (next === undefined || next === from) return;
    next.focus();
    // Links follow themselves, so routers and history see the navigation.
    if (next.matches("a[href]")) {
      next.click();
      return;
    }
    const page = indicators.get(next)?.() ?? 0;
    if (page > 0) host.go(page, "list-navigation", event);
  }

  function pressIndicator(event: Event, page: number): void {
    const target = event.target as Node | null;
    const el = sortedIndicators().find((indicator) => target !== null && indicator.contains(target));
    const mouse = event as MouseEvent;
    // A link opened in a new tab or window doesn't page this one.
    if (el?.matches("a[href]") === true && (mouse.ctrlKey || mouse.metaKey || mouse.shiftKey || mouse.button === 1)) return;
    // Safari doesn't focus buttons on click, so arrow keys would go nowhere.
    if (el !== undefined && el.ownerDocument.activeElement !== el) el.focus({ preventScroll: true });
    if (page > 0) host.go(page, "item-press", event);
  }

  // ---------------------------------------------------------------------------
  // Binding
  // ---------------------------------------------------------------------------

  function bindRoot(el: HTMLElement): () => void {
    root = el;
    enforceHidden(el.getRootNode());
    writeInterval();
    const doc = el.ownerDocument;
    const modality = trackInputModality(doc);
    const offs: (() => void)[] = [
      // Rotation pauses under the mouse, and stops when keyboard focus moves in.
      listen(el, "pointerenter", (event) => {
        if ((event as PointerEvent).pointerType === "mouse") setPause("hover", true);
      }),
      listen(el, "pointerleave", (event) => {
        if ((event as PointerEvent).pointerType === "mouse") setPause("hover", false);
      }),
      listen(el, "focusin", (event) => {
        const from = (event as FocusEvent).relatedTarget as Node | null;
        const state = get();
        if (state.playing && !state.disabled && modality.current === "keyboard" && !(from !== null && el.contains(from))) {
          host.setPlaying(false, "focus-in", event);
        }
      }),
      listen(doc, "visibilitychange", () => setPause("hidden", doc.visibilityState === "hidden")),
      () => modality.dispose(),
    ];
    if (typeof IntersectionObserver !== "undefined") {
      const observer = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (entry !== undefined) setPause("offscreen", !entry.isIntersecting);
      });
      observer.observe(el);
      offs.push(() => observer.disconnect());
    }
    // Rotation that would start by default doesn't when the user prefers less motion.
    if (get().playing && host.options().playing === undefined && prefersReducedMotion()) {
      set({ playing: false });
    }
    setRunning(get().playing && !get().disabled);
    if (measured) writeProgress(position());
    return () => {
      offs.forEach((off) => off());
      setRunning(false);
      pauses.clear();
      if (root === el) root = undefined;
    };
  }

  function bindViewport(el: HTMLElement): () => void {
    viewport = el;
    if (!get().disabled) viewportDetach = attachViewport(el);
    return () => {
      viewportDetach?.();
      viewportDetach = undefined;
      if (ownTabStop) el.removeAttribute("tabindex");
      ownTabStop = false;
      if (viewport === el) viewport = undefined;
    };
  }

  function bindContent(el: HTMLElement): () => void {
    content = el;
    return () => {
      if (content === el) content = undefined;
    };
  }

  function bindItem(el: HTMLElement): () => void {
    items.add(el);
    resizeObserver?.observe(el);
    queueMeasure();
    const indexOf = (): number => slides().indexOf(el);
    const offs = [
      listen(el, "focusin", () => set({ focused: indexOf() })),
      listen(el, "focusout", (event) => {
        if (!el.contains((event as FocusEvent).relatedTarget as Node | null) && get().focused === indexOf()) {
          set({ focused: null });
        }
      }),
    ];
    return () => {
      offs.forEach((off) => off());
      if (get().focused === indexOf()) set({ focused: null });
      items.delete(el);
      resizeObserver?.unobserve(el);
      el.style.removeProperty("order");
      el.style.removeProperty("--carousel-item-progress");
      queueMeasure();
    };
  }

  function bindIndicator(el: HTMLElement, page: () => number): () => void {
    indicators.set(el, page);
    return () => {
      indicators.delete(el);
    };
  }

  return {
    bindRoot,
    bindViewport,
    bindContent,
    bindItem,
    bindIndicator,
    onViewportKeyDown,
    onIndicatorKeyDown,
    pressIndicator,
    followDirection,
    followLater: () => queueMicrotask(() => followPage()),
    progress,
    destroy() {
      destroyed = true;
      unsubscribe();
      stopSpring();
      clearTimeout(timer);
      clearTimeout(restTimer);
      viewportDetach?.();
      viewportDetach = undefined;
    },
  };
}
