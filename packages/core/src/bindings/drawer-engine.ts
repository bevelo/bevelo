// The engine of a drawer in sheet mode: where the panel rests, how it gets
// there, and what follows it.
//
// The primitive owns the state a render shows (the resting place, whether a
// finger is on the panel, whether the page is still modal). This module owns
// the DOM the state is drawn on: the panel's `translate`, its backdrop's
// opacity, the outlets, the theme color, and the nested marks. A finger writes
// styles once per frame and no state; a settle is one WAAPI animation per
// element on a spring sampled into `linear()`.
//
// Geometry. `extent` is how many px of the panel show, measured from its edge.
// The panel is drawn with `translate` along its axis, so an extent e is the
// translate `closingSign * (size - e)`; a closed panel's extent is negative.
//
// Effects. progress is 0 closed and 1 at the largest place. expand is 0 at the
// second largest place and 1 at the largest; with one place it is progress. dim
// is 0 closed and 1 at the smallest place, or, with `modalAbove`, 0 at that place
// and 1 at the next one.
//
// Internal module: not a public subpath.

import { solveSpring } from "@bevelo/motion";
import { handoffScroll, rubberBand, SHEET_BAND } from "../foundation/popups";
import type { SheetDirection } from "../foundation/popups";
import {
  closedExtent,
  decideDrawerRelease,
  drawerSpring,
  nearestSnapIndex,
  resolveSnapPoints,
  snapExtent,
  snapIndexOf,
  stepSnapIndex,
} from "../foundation/popups/drawer-snap";
import type { ResolvedSnapPoint, SnapPoint } from "../foundation/popups/drawer-snap";
import { createDetails, createDismissAttempt } from "../kernel/details";
import { attachPointerDriver, scrollAreaOf } from "./drawer-pointer";
import type { DrawerPointerHost } from "./drawer-pointer";
import { readReducedMotion } from "./dialog-behavior";

/** A settle's reason, as the snap callback reports it. */
export type DrawerSnapReason = "swipe" | "handle-press" | "handle-key" | "content-resize" | "imperative";

import type { DrawerOutletEntry } from "../primitives/drawer";

/** The slice of the primitive a binding reads. Kept structural so the engine never imports the primitive. */
export interface DrawerEngineOptions {
  readonly side?: SheetDirection | undefined;
  readonly snapPoints?: readonly SnapPoint[] | undefined;
  readonly defaultSnapPoint?: SnapPoint | undefined;
  readonly snapPoint?: SnapPoint | null | undefined;
  readonly modalAbove?: SnapPoint | undefined;
  readonly dismissible?: boolean | undefined;
  readonly swipeToDismiss?: boolean | undefined;
  readonly dismissThreshold?: number | undefined;
  readonly expandOnScroll?: boolean | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly themeColor?: boolean | undefined;
  readonly outlets?: (() => readonly DrawerOutletEntry[]) | undefined;
}

/** The slice of the primitive's state the engine writes. */
export interface DrawerEngineStateWrite {
  readonly points: readonly ResolvedSnapPoint[];
  readonly resting: number;
  readonly restingId: string;
  readonly dragging: boolean;
  readonly interactive: boolean;
  readonly nested: boolean;
  readonly nestedOpen: boolean;
  readonly stack: number;
}

/** What a binding context offers the engine. */
export interface DrawerEngineContext {
  /** The primitive's own api object: the key one engine is kept under for the instance. */
  readonly key: object;
  readonly api: {
    isOpen(): boolean;
    dismiss(reason: string): boolean | void;
    setSheet(patch: Partial<DrawerEngineStateWrite>): void;
    pendingSnap(): SnapPoint | undefined;
    clearPendingSnap(): void;
  };
  readonly options: () => DrawerEngineOptions;
  readonly get: () => DrawerEngineStateWrite;
  readonly emit: (name: string, ...args: unknown[]) => void;
}

/** One engine per primitive instance. */
interface Engine {
  ctx: DrawerEngineContext;
  viewport: HTMLElement | null;
  panel: HTMLElement | null;
  backdrop: HTMLElement | null;
  points: readonly ResolvedSnapPoint[];
  /** The panel's extent when it is not animating, px. */
  extent: number;
  /** The extent a settle or a closing animation ends at, px. */
  target: number;
  /** Animations on the panel and the backdrop of the settle in progress. */
  panelMotion: Animation | undefined;
  backdropMotion: Animation | undefined;
  /** Token of the settle in progress; a finished settle with a stale token does nothing. */
  token: number;
  wasOpen: boolean;
  /** The extent a finger gesture started from, and the travel it has made. */
  gestureFrom: number;
  travel: number;
  dragLive: boolean;
  /** The theme color as the document wrote it, restored when the drawer closes. */
  themeOriginal: string | undefined;
  /** The controlled place last seen, so a commit only settles on a change. */
  controlledId: string | undefined;
  /** The resize observer that re-measures the content. */
  observer: ResizeObserver | undefined;
  detachDriver: (() => void) | undefined;
  detachKeys: (() => void) | undefined;
  handleClick: ((event: Event) => void) | undefined;
}

const engines = new WeakMap<object, Engine>();
/** Drawers in sheet mode that are open, bottom first. */
const openSheets: Engine[] = [];

/** The keyframes' easing sample count for a spring. */
const SPRING_STOPS = 48;

const REDUCED_FADE_MS = 150;

/** The viewport's inset on each side: the bottom edge follows the on-screen keyboard. */
const INSET: Record<SheetDirection, string> = {
  bottom: "0 0 var(--keyboard-inset, 0px) 0",
  top: "0 0 0 0",
  left: "0 auto 0 0",
  right: "0 0 0 auto",
};

/** The vertical axis for top and bottom panels. */
function isVertical(side: SheetDirection): boolean {
  return side === "bottom" || side === "top";
}

/** +1 when a positive translate moves toward closing, -1 otherwise. */
function closingSign(side: SheetDirection): 1 | -1 {
  return side === "bottom" || side === "right" ? 1 : -1;
}

/** The axis translate of an extent, px. */
function offsetOf(side: SheetDirection, size: number, extent: number): number {
  return closingSign(side) * (size - extent);
}

/** The inline `translate` value for an offset along the drawer's axis. */
function translateValue(side: SheetDirection, offset: number): string {
  return isVertical(side) ? `0px ${offset}px` : `${offset}px 0px`;
}

/** The size of the panel along the drawer's axis. */
function sizeOf(panel: HTMLElement, side: SheetDirection): number {
  return isVertical(side) ? panel.offsetHeight : panel.offsetWidth;
}

/** The extent of the panel's content along the drawer's axis. */
function contentOf(panel: HTMLElement, side: SheetDirection): number {
  return isVertical(side) ? panel.scrollHeight : panel.scrollWidth;
}

/** The space along the drawer's axis: the window's height or width. */
function containerOf(panel: HTMLElement, side: SheetDirection): number {
  const win = panel.ownerDocument.defaultView;
  const raw = win === null ? 0 : isVertical(side) ? win.innerHeight : win.innerWidth;
  return Number.isFinite(raw) ? raw : 0;
}

/** The sampled `linear()` easing of a spring from 0 to 1 that starts with `velocity` (per ms, normalised). */
function springLinear(
  stiffness: number,
  damping: number,
  velocity: number,
): { easing: string; duration: number } {
  const solution = solveSpring({ stiffness, damping, from: 0, to: 1, velocity: velocity * 1000 });
  const duration = Math.max(1, Math.round(solution.duration(0.001) * 1000));
  const samples: string[] = [];
  for (let index = 0; index <= SPRING_STOPS; index += 1) {
    const value = solution.at((duration * index) / SPRING_STOPS / 1000);
    samples.push(String(Math.round(value * 100000) / 100000));
  }
  return { easing: `linear(${samples.join(", ")})`, duration };
}

/** Progress and expansion and dim for an extent. */
function effectsOf(
  points: readonly ResolvedSnapPoint[],
  extent: number,
  modalAbove: number | undefined,
): { progress: number; expand: number; dim: number } {
  const largest = points[points.length - 1]?.extent ?? 0;
  const second = points.length > 1 ? (points[points.length - 2]?.extent ?? 0) : 0;
  const progress = largest > 0 ? clamp(extent / largest, 0, 2) : 0;
  const expand =
    points.length <= 1 ? progress : largest > second ? clamp((extent - second) / (largest - second), 0, 1) : 1;
  let dim: number;
  const smallest = points[0]?.extent ?? 0;
  if (modalAbove === undefined) {
    dim = smallest > 0 ? clamp(extent / smallest, 0, 1) : 0;
  } else {
    const next = points.find((point) => point.extent > modalAbove + 0.5);
    dim = next === undefined ? 0 : clamp((extent - modalAbove) / (next.extent - modalAbove), 0, 1);
  }
  return { progress, expand, dim };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

/** A theme color darkened by `amount` black, as an rgb() string; undefined when the color is not one this reads. */
function darkenColor(text: string, amount: number): string | undefined {
  const value = text.trim();
  let rgb: [number, number, number] | undefined;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (hex !== null) {
    const digits = hex[1]!.length === 3 ? [...hex[1]!].map((char) => char + char).join("") : hex[1]!;
    rgb = [0, 2, 4].map((at) => parseInt(digits.slice(at, at + 2), 16)) as [number, number, number];
  } else {
    const func = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)/i.exec(value);
    if (func !== null) {
      rgb = [Number(func[1]), Number(func[2]), Number(func[3])];
    }
  }
  if (rgb === undefined) {
    return undefined;
  }
  const scale = 1 - clamp(amount, 0, 1);
  const parts = rgb.map((channel) => Math.round(channel * scale));
  return `rgb(${parts[0]} ${parts[1]} ${parts[2]})`;
}

function themeMeta(doc: Document | undefined): HTMLMetaElement | null {
  return doc === undefined ? null : doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
}

/** Registers the drawer's variables once per document, as non-inheriting numbers. */
function registerVariables(doc: Document): void {
  if (doc.getElementById("bevelo-drawer-variables") !== null) {
    return;
  }
  const style = doc.createElement("style");
  style.id = "bevelo-drawer-variables";
  style.textContent = [
    "@property --drawer-progress { syntax: \"<number>\"; inherits: false; initial-value: 0; }",
    "@property --drawer-dim { syntax: \"<number>\"; inherits: false; initial-value: 0; }",
    "@property --drawer-expand { syntax: \"<number>\"; inherits: false; initial-value: 0; }",
    "@property --drawer-stack { syntax: \"<number>\"; inherits: false; initial-value: 0; }",
  ].join("\n");
  (doc.head ?? doc.documentElement).append(style);
}

function engineFor(ctx: DrawerEngineContext): Engine {
  const key = ctx.key;
  const existing = engines.get(key);
  if (existing !== undefined) {
    existing.ctx = ctx;
    return existing;
  }
  const created: Engine = {
    ctx,
    viewport: null,
    panel: null,
    backdrop: null,
    points: [],
    extent: 0,
    target: 0,
    panelMotion: undefined,
    backdropMotion: undefined,
    token: 0,
    wasOpen: false,
    gestureFrom: 0,
    travel: 0,
    dragLive: false,
    themeOriginal: undefined,
    observer: undefined,
    controlledId: undefined,
    detachDriver: undefined,
    detachKeys: undefined,
    handleClick: undefined,
  };
  engines.set(key, created);
  return created;
}

/** The side the panel sits on, from the options. */
function sideOfEngine(engine: Engine): SheetDirection {
  return engine.ctx.options().side ?? "bottom";
}

/** The panel's extent now: the animated value while a settle runs, the stored one otherwise. */
function liveExtent(engine: Engine): number {
  const panel = engine.panel;
  if (panel === null || engine.panelMotion === undefined) {
    return engine.extent;
  }
  const side = sideOfEngine(engine);
  const computed = getComputedStyle(panel).translate;
  const parts = computed.split(" ").map((part) => parseFloat(part));
  const offset = (isVertical(side) ? parts[1] : parts[0]) ?? 0;
  if (!Number.isFinite(offset)) {
    return engine.extent;
  }
  return sizeOf(panel, side) - closingSign(side) * offset;
}

/** Stops the settle in progress and writes the extent it had reached. */
function stopMotion(engine: Engine): void {
  engine.token += 1;
  if (engine.panelMotion !== undefined) {
    const extent = liveExtent(engine);
    engine.panelMotion.cancel();
    engine.panelMotion = undefined;
    engine.extent = extent;
    writeExtent(engine, extent);
  }
  engine.backdropMotion?.cancel();
  engine.backdropMotion = undefined;
}

/** Writes the panel's translate and the effects for an extent, without animating. */
function writeExtent(engine: Engine, extent: number): void {
  const panel = engine.panel;
  if (panel === null) {
    return;
  }
  const side = sideOfEngine(engine);
  panel.style.translate = translateValue(side, offsetOf(side, sizeOf(panel, side), extent));
  applyEffects(engine, extent);
}

/** Writes progress, expansion, dim, outlets and the backdrop for an extent. */
function applyEffects(engine: Engine, extent: number): void {
  const options = engine.ctx.options();
  const modalAbove = modalAboveExtent(engine);
  const { progress, expand, dim } = effectsOf(engine.points, extent, modalAbove);
  engine.panel?.style.setProperty("--drawer-progress", String(progress));
  engine.panel?.style.setProperty("--drawer-expand", String(expand));
  engine.panel?.style.setProperty("--drawer-dim", String(dim));
  if (engine.backdrop !== null && engine.backdropMotion === undefined) {
    engine.backdrop.style.opacity = String(dim);
  }
  for (const outlet of options.outlets?.() ?? []) {
    for (const [key, values] of Object.entries(outlet.keyframes)) {
      const from = values[0] ?? 1;
      const to = values[values.length - 1] ?? from;
      if (progress <= 0) {
        outlet.element.style.removeProperty(key);
        outlet.element.style.removeProperty("--drawer-progress");
        continue;
      }
      outlet.element.style.setProperty(key, String(from + (to - from) * progress));
    }
    outlet.element.style.setProperty("--drawer-progress", String(progress));
    outlet.element.style.setProperty("--drawer-expand", String(expand));
    outlet.element.style.setProperty("--drawer-dim", String(dim));
  }
}

/** The extent `modalAbove` names, or undefined. */
function modalAboveExtent(engine: Engine): number | undefined {
  const options = engine.ctx.options();
  if (options.modalAbove === undefined) {
    return undefined;
  }
  const raw = snapExtent(options.modalAbove, containerContext(engine));
  return Number.isFinite(raw) ? raw : undefined;
}

function containerContext(engine: Engine): { container: number; content: number } {
  const panel = engine.panel;
  const side = sideOfEngine(engine);
  return {
    container: panel === null ? 0 : containerOf(panel, side),
    content: panel === null ? 0 : contentOf(panel, side),
  };
}

/** Whether the drawer rests at or below its modal point, where it is interactive. */
function isInteractive(engine: Engine, restingExtent: number): boolean {
  const modalAbove = modalAboveExtent(engine);
  return modalAbove !== undefined && restingExtent <= modalAbove + 0.5;
}

/** Measures the panel and resolves the points. */
function measure(engine: Engine): void {
  const panel = engine.panel;
  if (panel === null) {
    return;
  }
  const options = engine.ctx.options();
  const side = sideOfEngine(engine);
  const points = resolveSnapPoints(options.snapPoints ?? ["content"], {
    container: containerOf(panel, side),
    content: contentOf(panel, side),
  });
  engine.points = points;
}

/** Settles the panel on a place, with the reason a host reports. */
function settle(engine: Engine, index: number, reason: DrawerSnapReason | undefined, velocity: number): void {
  const panel = engine.panel;
  const point = engine.points[index];
  if (panel === null || point === undefined) {
    return;
  }
  const state = engine.ctx.get();
  const from = liveExtent(engine);
  let target = point.extent;
  let resting = index;
  if (reason !== undefined && point.id !== state.restingId) {
    const details = createDetails({ reason });
    engine.ctx.emit("onSnapPointChange", point.value, details);
    if (details.canceled) {
      // The host refused the place: the panel settles back where it was.
      const back = nearestSnapIndex(engine.points, from);
      resting = state.resting >= 0 ? state.resting : Math.max(back, 0);
      target = engine.points[resting]?.extent ?? target;
    }
  }
  const restingPoint = engine.points[resting];
  if (restingPoint === undefined) {
    return;
  }
  if (resting === index) {
    engine.ctx.api.setSheet({
      points: engine.points,
      resting,
      restingId: restingPoint.id,
      interactive: isInteractive(engine, restingPoint.extent),
    });
  } else {
    engine.ctx.api.setSheet({
      points: engine.points,
      resting,
      restingId: restingPoint.id,
    });
  }
  animateExtent(engine, from, target, velocity, { kind: "settle" });
}

/** Runs one settle from `from` to `to` extent; closing animates the exit. */
function animateExtent(
  engine: Engine,
  from: number,
  to: number,
  velocity: number,
  options: { readonly kind: MotionKind; readonly onDone?: () => void },
): void {
  const panel = engine.panel;
  if (panel === null) {
    return;
  }
  stopMotion(engine);
  const side = sideOfEngine(engine);
  const reduced = engine.ctx.options().reducedMotion ?? readReducedMotion(panel.ownerDocument);
  const size = sizeOf(panel, side);
  const token = engine.token;
  const closing = options.kind === "close";
  // Open and close fade with no slide when the page asks for reduced motion.
  const fade = reduced && options.kind !== "settle";
  // Velocity is px/ms toward closing; the spring runs in the opposite sense in extent terms.
  const span = to - from;
  const normalised = span === 0 ? 0 : (-velocity) / span;
  const spring = drawerSpring({ fast: Math.abs(velocity) > 0.5, reduced });
  const motion = springLinear(spring.stiffness, spring.damping, normalised);
  const duration = reduced ? 200 : motion.duration;
  const dimFrom = effectsOf(engine.points, from, modalAboveExtent(engine)).dim;
  const dimTo = closing ? 0 : effectsOf(engine.points, to, modalAboveExtent(engine)).dim;

  engine.target = to;
  panel.style.translate = translateValue(side, offsetOf(side, size, to));
  if (typeof panel.animate !== "function") {
    // No Web Animations API here (jsdom, older engines): the final state is set at once.
    engine.panelMotion = undefined;
    engine.backdropMotion = undefined;
    engine.extent = to;
    writeExtent(engine, to);
    if (engine.backdrop !== null) {
      engine.backdrop.style.opacity = String(dimTo);
    }
    if (!closing) {
      applyThemeColor(engine, dimTo, false);
    }
    options.onDone?.();
    return;
  }
  const panelAnimation = fade
    ? panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: REDUCED_FADE_MS, easing: "linear", fill: "none" })
    : panel.animate(
        [
          { translate: translateValue(side, offsetOf(side, size, from)) },
          { translate: translateValue(side, offsetOf(side, size, to)) },
        ],
        { duration, easing: motion.easing, fill: "none" },
      );
  engine.panelMotion = panelAnimation;

  const backdrop = engine.backdrop;
  if (backdrop !== null) {
    engine.backdropMotion = backdrop.animate(
      [{ opacity: fade && !closing ? 0 : dimFrom }, { opacity: dimTo }],
      { duration: fade ? REDUCED_FADE_MS : duration, easing: fade ? "linear" : motion.easing, fill: "none" },
    );
  }
  if (!closing) {
    applyThemeColor(engine, dimTo, false);
  }

  panelAnimation.finished
    .then(() => {
      if (token !== engine.token) {
        return;
      }
      engine.panelMotion = undefined;
      engine.backdropMotion = undefined;
      engine.extent = to;
      writeExtent(engine, to);
      if (backdrop !== null) {
        backdrop.style.opacity = String(dimTo);
      }
      options.onDone?.();
    })
    .catch(() => {
      // Cancelled by a finger or a newer settle, which own the extent now.
    });
}

/** What a settle is for: opening, closing, or moving between places. */
type MotionKind = "open" | "close" | "settle";

/** Sets the theme color to the page's own color darkened by the dim, or restores the original. */
function applyThemeColor(engine: Engine, dim: number, restore: boolean): void {
  if (engine.ctx.options().themeColor !== true) {
    return;
  }
  const meta = themeMeta(engine.panel?.ownerDocument);
  if (meta === null) {
    return;
  }
  if (engine.themeOriginal === undefined) {
    engine.themeOriginal = meta.content;
  }
  if (restore) {
    meta.content = engine.themeOriginal;
    engine.themeOriginal = undefined;
    return;
  }
  const darkened = darkenColor(engine.themeOriginal, 0.2 * dim);
  if (darkened !== undefined) {
    meta.content = darkened;
  }
}

/** Opens the panel from closed to its resting place. */
function openSheet(engine: Engine): void {
  const panel = engine.panel;
  if (panel === null) {
    return;
  }
  measure(engine);
  const options = engine.ctx.options();
  const pending = engine.ctx.api.pendingSnap();
  const wanted = pending ?? options.snapPoint ?? options.defaultSnapPoint;
  let index = wanted === undefined ? 0 : snapIndexOf(engine.points, String(wanted));
  if (index < 0) {
    index = 0;
  }
  engine.ctx.api.clearPendingSnap();
  const place = engine.points[index];
  if (place === undefined) {
    return;
  }
  engine.wasOpen = true;
  openSheets.push(engine);
  engine.ctx.api.setSheet({
    points: engine.points,
    resting: index,
    restingId: place.id,
    interactive: isInteractive(engine, place.extent),
  });
  const side = sideOfEngine(engine);
  // The panel is held at its closed place for the first frame, then springs open.
  engine.extent = closedExtent(side);
  writeExtent(engine, engine.extent);
  animateExtent(engine, closedExtent(side), place.extent, 0, { kind: "open" });
  refreshNested();
}

/** Recomputes the nested marks of every open drawer. */
function refreshNested(): void {
  const last = openSheets.length - 1;
  openSheets.forEach((engine, index) => {
    engine.ctx.api.setSheet({
      nested: index === last && index > 0,
      nestedOpen: index < last,
      stack: last - index,
    });
    engine.panel?.style.setProperty("--drawer-stack", String(last - index));
  });
}

/** Removes a drawer from the open stack. */
function leaveStack(engine: Engine): void {
  const at = openSheets.indexOf(engine);
  if (at >= 0) {
    openSheets.splice(at, 1);
  }
  refreshNested();
}

/** Arrow key directions per side: the key that grows the drawer. */
function growKey(side: SheetDirection): { key: string; direction: 1 | -1 } {
  switch (side) {
    case "bottom":
      return { key: "ArrowUp", direction: 1 };
    case "top":
      return { key: "ArrowDown", direction: 1 };
    case "left":
      return { key: "ArrowRight", direction: 1 };
    case "right":
      return { key: "ArrowLeft", direction: 1 };
  }
}

/**
 * Pushes a refused drawer a few px toward closing and back, so the refusal is
 * felt. The push is its own animation and does not touch the drawer's state.
 */
export function drawerNudge(api: object): void {
  const engine = engines.get(api);
  const panel = engine?.panel;
  if (engine === undefined || panel === undefined || panel === null) {
    return;
  }
  if (typeof panel.animate !== "function") {
    // No Web Animations API here: a refused dismissal has no bounce to show.
    return;
  }
  const side = sideOfEngine(engine);
  const rest = engine.extent;
  const pushed = offsetOf(side, sizeOf(panel, side), rest - 12);
  const restOffset = offsetOf(side, sizeOf(panel, side), rest);
  panel.animate(
    [
      { translate: translateValue(side, restOffset) },
      { translate: translateValue(side, pushed) },
      { translate: translateValue(side, restOffset) },
    ],
    { duration: 240, easing: "ease-out", fill: "none" },
  );
}

/** The handle's element inside the panel, if one is rendered. */
function handleOf(panel: HTMLElement, target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) {
    return null;
  }
  const handle = target.closest<HTMLElement>('[data-slot="drawer-handle"]');
  return handle !== null && panel.contains(handle) ? handle : null;
}

/** The driver's host: a press catches the panel, a drag moves it, a release settles or closes it. */
function driverHost(engine: Engine): DrawerPointerHost {
  const side = sideOfEngine(engine);
  return {
    side,
    accepts: () => engine.points.length > 0,
    begin() {
      stopMotion(engine);
      engine.gestureFrom = liveExtent(engine);
      engine.travel = 0;
    },
    started() {
      engine.dragLive = true;
      engine.ctx.api.setSheet({ dragging: true });
    },
    move(delta, target) {
      const panel = engine.panel;
      if (panel === null) {
        return;
      }
      const options = engine.ctx.options();
      const body = scrollAreaOf(target, panel, isVertical(side));
      if (body !== null) {
        const maxRoom = Math.max(0, (engine.points[engine.points.length - 1]?.extent ?? 0) - liveExtent(engine));
        const scroll = handoffScroll({
          scrollTop: body.scrollTop,
          scrollHeight: isVertical(side) ? body.scrollHeight : body.scrollWidth,
          clientHeight: isVertical(side) ? body.clientHeight : body.clientWidth,
          delta,
          room: maxRoom,
          expandOnScroll: options.expandOnScroll !== false,
        });
        body.scrollTop += scroll.scrollDelta;
        engine.travel -= scroll.extentDelta;
      } else {
        engine.travel += delta;
      }
      const extent = followExtent(engine);
      engine.extent = extent;
      writeExtent(engine, extent);
    },
    end(velocity) {
      const options = engine.ctx.options();
      const extent = liveExtent(engine);
      engine.extent = extent;
      engine.dragLive = false;
      engine.ctx.api.setSheet({ dragging: false });
      const release = decideDrawerRelease({
        points: engine.points,
        extent,
        velocity,
        dismissible: canDismissByDrag(engine),
        ...(options.dismissThreshold === undefined ? {} : { dismissThreshold: options.dismissThreshold }),
      });
      if (release.action === "close") {
        engine.ctx.api.dismiss("swipe");
        return;
      }
      if (release.refused && options.swipeToDismiss !== false) {
        engine.ctx.emit("onDismissAttempt", createDismissAttempt({ reason: "swipe" }));
      }
      settle(engine, release.action === "settle" ? release.index : nearestSnapIndex(engine.points, extent), "swipe", velocity);
    },
    cancel() {
      engine.dragLive = false;
      engine.ctx.api.setSheet({ dragging: false });
      const state = engine.ctx.get();
      const back = state.resting >= 0 ? state.resting : nearestSnapIndex(engine.points, liveExtent(engine));
      animateExtent(engine, liveExtent(engine), engine.points[back]?.extent ?? 0, 0, { kind: "settle" });
    },
  };
}

/**
 * Where a finger has put the panel. Between the places it follows the finger one
 * to one; past the largest place, and below the smallest when a swipe may not
 * close, it resists on the sheet's band. A drawer with one place that may not be
 * closed still resists, so a refused swipe is felt.
 */
function followExtent(engine: Engine): number {
  const points = engine.points;
  const largest = points[points.length - 1]?.extent ?? 0;
  const smallest = points[0]?.extent ?? 0;
  const finger = engine.gestureFrom - engine.travel;
  if (!Number.isFinite(finger)) {
    return engine.gestureFrom;
  }
  if (finger > largest) {
    return largest + rubberBand(finger - largest, SHEET_BAND);
  }
  if (canDismissByDrag(engine)) {
    return Math.max(0, finger);
  }
  if (finger < smallest) {
    return smallest - rubberBand(smallest - finger, SHEET_BAND);
  }
  return finger;
}

/** Whether a finger may dismiss the drawer. */
function canDismissByDrag(engine: Engine): boolean {
  const options = engine.ctx.options();
  return options.dismissible !== false && options.swipeToDismiss !== false;
}

/** Binds the sheet's viewport: the layer's host, laid out to its side. */
export function bindDrawerViewport(
  viewport: HTMLElement,
  ctx: DrawerEngineContext,
): () => void {
  const engine = engineFor(ctx);
  engine.viewport = viewport;
  const side = sideOfEngine(engine);
  const saved = viewport.getAttribute("style");
  const vertical = isVertical(side);
  viewport.style.position = "fixed";
  viewport.style.inset = INSET[side];
  viewport.style.display = "flex";
  viewport.style.flexDirection = vertical ? "column" : "row";
  viewport.style.justifyContent = side === "top" || side === "left" ? "flex-start" : "flex-end";
  viewport.style.alignItems = "stretch";
  viewport.style.pointerEvents = "none";
  viewport.style.width = vertical ? "100%" : "auto";
  viewport.style.height = vertical ? "auto" : "100%";
  viewport.style.overflow = "visible";
  viewport.style.zIndex = "auto";
  viewport.dataset["sheet"] = "";
  return () => {
    if (saved === null) {
      viewport.removeAttribute("style");
    } else {
      viewport.setAttribute("style", saved);
    }
    delete viewport.dataset["sheet"];
    if (engine.viewport === viewport) {
      engine.viewport = null;
    }
  };
}

/**
 * Binds the sheet's panel: the dialog's layer, the drag, the handle, the
 * measurements, and the settles the state asks for.
 */
export function bindDrawerSheetPanel(
  panel: HTMLElement,
  ctx: DrawerEngineContext,
): () => void {
  const engine = engineFor(ctx);
  engine.panel = panel;
  registerVariables(panel.ownerDocument);
  const saved = panel.getAttribute("style");
  panel.style.touchAction = "none";
  panel.style.pointerEvents = "auto";
  panel.style.position = "relative";
  panel.style.setProperty("--drawer-stack", "0");
  engine.detachDriver = attachPointerDriver(panel, driverHost(engine));

  const onClick = (event: Event): void => {
    const handle = handleOf(panel, event.target);
    if (handle === null || engine.dragLive) {
      return;
    }
    const state = engine.ctx.get();
    const next = stepSnapIndex(engine.points.length, state.resting, 1, true);
    if (next >= 0) {
      settle(engine, next, "handle-press", 0);
    }
  };
  const onKey = (event: KeyboardEvent): void => {
    const handle = handleOf(panel, event.target);
    if (handle === null) {
      return;
    }
    const state = engine.ctx.get();
    const grow = growKey(sideOfEngine(engine));
    let next: number | undefined;
    if (event.key === grow.key) {
      next = stepSnapIndex(engine.points.length, state.resting, grow.direction, false);
    } else if (event.key === reverseKey(grow.key)) {
      next = stepSnapIndex(engine.points.length, state.resting, -grow.direction as 1 | -1, false);
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = engine.points.length - 1;
    }
    if (next === undefined || next < 0) {
      return;
    }
    event.preventDefault();
    settle(engine, next, "handle-key", 0);
  };
  panel.addEventListener("click", onClick);
  panel.addEventListener("keydown", onKey);
  engine.detachKeys = () => {
    panel.removeEventListener("click", onClick);
    panel.removeEventListener("keydown", onKey);
  };
  const win = panel.ownerDocument.defaultView;
  if (win !== null && typeof win.ResizeObserver === "function") {
    engine.observer = new win.ResizeObserver(() => {
      if (!ctx.api.isOpen() || engine.panel === null || engine.dragLive) {
        return;
      }
      remeasure(engine);
    });
    engine.observer.observe(panel);
  }
  return () => {
    engine.detachDriver?.();
    engine.detachDriver = undefined;
    engine.detachKeys?.();
    engine.detachKeys = undefined;
    engine.observer?.disconnect();
    engine.observer = undefined;
    stopMotion(engine);
    if (saved === null) {
      panel.removeAttribute("style");
    } else {
      panel.setAttribute("style", saved);
    }
    if (engine.panel === panel) {
      engine.panel = null;
    }
  };
}

function reverseKey(key: string): string {
  const pairs: Record<string, string> = {
    ArrowUp: "ArrowDown",
    ArrowDown: "ArrowUp",
    ArrowLeft: "ArrowRight",
    ArrowRight: "ArrowLeft",
  };
  return pairs[key] ?? "";
}

/** Re-resolves the points after the content changed, and settles the same place on its new extent. */
function remeasure(engine: Engine): void {
  const before = engine.points;
  measure(engine);
  if (engine.points.length === 0) {
    return;
  }
  const state = engine.ctx.get();
  const index = snapIndexOf(engine.points, state.restingId);
  const place = index >= 0 ? index : Math.min(Math.max(state.resting, 0), engine.points.length - 1);
  const moved = before.length !== engine.points.length || before[place]?.extent !== engine.points[place]?.extent;
  if (moved) {
    engine.ctx.api.setSheet({ points: engine.points, resting: place, restingId: engine.points[place]!.id });
    animateExtent(engine, liveExtent(engine), engine.points[place]!.extent, 0, { kind: "settle" });
  }
}

/** Binds the sheet's backdrop: its opacity follows the drawer's dim. */
export function bindDrawerBackdrop(backdrop: HTMLElement, ctx: DrawerEngineContext): () => void {
  const engine = engineFor(ctx);
  engine.backdrop = backdrop;
  return () => {
    if (engine.backdrop === backdrop) {
      engine.backdrop = null;
    }
    engine.backdropMotion?.cancel();
    engine.backdropMotion = undefined;
  };
}

/**
 * Reacts to a commit: an open starts the opening settle, and a resting change
 * or a controlled place settles the panel. Called after every commit.
 */
export function syncDrawerSheet(ctx: DrawerEngineContext): void {
  const engine = engineFor(ctx);
  const open = ctx.api.isOpen();
  if (open && !engine.wasOpen && engine.panel !== null) {
    openSheet(engine);
    return;
  }
  if (!open) {
    return;
  }
  // A host that controls the place moves the panel when the value changes, not on every commit.
  const controlled = ctx.options().snapPoint;
  const id = controlled === undefined || controlled === null ? undefined : String(controlled);
  if (id !== engine.controlledId) {
    engine.controlledId = id;
    if (id !== undefined && engine.panel !== null && !engine.dragLive && id !== ctx.get().restingId) {
      const index = snapIndexOf(engine.points, id);
      if (index >= 0) {
        settle(engine, index, "imperative", 0);
      }
    }
  }
}

/** Called when the drawer's exit starts. Animates the panel closed and reports when it has finished. */
export function exitDrawerSheet(
  ctx: DrawerEngineContext,
  element: HTMLElement,
  done: () => void,
): (() => void) | undefined {
  const engine = engineFor(ctx);
  if (engine.panel === null) {
    return undefined;
  }
  if (element !== engine.panel && element !== engine.backdrop) {
    return undefined;
  }
  leaveStack(engine);
  engine.wasOpen = false;
  if (element === engine.backdrop) {
    if (typeof element.animate !== "function") {
      // No Web Animations API here (jsdom, older engines): the fade is instant.
      done();
      return undefined;
    }
    const anim = element.animate([{ opacity: element.style.opacity || "0" }, { opacity: 0 }], {
      duration: engine.ctx.options().reducedMotion ? REDUCED_FADE_MS : 200,
      fill: "none",
    });
    anim.finished.then(done).catch(() => undefined);
    return () => anim.cancel();
  }
  const from = liveExtent(engine);
  const closed = closedExtent(sideOfEngine(engine));
  animateExtent(engine, from, closed, 0, {
    kind: "close",
    onDone: () => {
      applyThemeColor(engine, 0, true);
      done();
    },
  });
  return () => {
    engine.token += 1;
    engine.panelMotion?.cancel();
    engine.panelMotion = undefined;
  };
}

/** The viewport of the drawer whose api this is, for the layer to promote. */
export function drawerLayerHost(api: object): HTMLElement | null {
  return engines.get(api)?.viewport ?? null;
}

/** The exit of the drawer whose api this is, for the presence to wait on. */
export function drawerExitMotion(
  api: object,
  element: HTMLElement,
  done: () => void,
): (() => void) | undefined {
  const engine = engines.get(api);
  return engine === undefined ? undefined : exitDrawerSheet(engine.ctx, element, done);
}

export { isInteractive as drawerIsInteractive, effectsOf as drawerEffects };
