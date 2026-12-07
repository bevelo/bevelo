// The engine of a drawer in sheet mode: where the panel rests, how it gets
// there, and what follows it.
//
// The primitive owns the state a render shows (the resting place, whether a
// finger is on the panel, whether the page is still modal). This module owns
// the DOM the state is drawn on: the panel's `translate`, and through
// `drawer-effects` the backdrop, the variables, the outlets, the drawers stacked
// beneath and the theme color. A finger writes styles once per frame and no
// state; a settle is one WAAPI animation per changing value, all on one spring
// sampled into `linear()` and started together.
//
// Geometry. `extent` is how many px of the panel show, measured from its edge.
// The panel is drawn with `translate` along its axis, so an extent e is the
// translate `closingSign * (size - e)`; a closed panel's extent is negative.
//
// Internal module: not a public subpath.

import { solveSpring } from "@bevelo/motion";
import { createVelocityTracker } from "@bevelo/runtime";
import type { PointerSignal } from "@bevelo/runtime";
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
import type { DrawerOutletEntry } from "../primitives/drawer";
import { attachPointerDriver, scrollAreaOf } from "./drawer-pointer";
import type { DrawerPointerHost } from "./drawer-pointer";
import {
  animateTracks,
  darkenColor,
  frameOf,
  registerVariables,
  themeMetaOf,
  trackFrames,
  writeFrame,
  writeOutlets,
} from "./drawer-effects";
import type { EffectFrame, EffectTargets, StackedPanel } from "./drawer-effects";
import { readReducedMotion } from "./dialog-behavior";

/** A settle's reason, as the snap callback reports it. */
type SnapReason = "swipe" | "handle-press" | "handle-key" | "content-resize" | "imperative";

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
  readonly driver?: "auto" | "pointer" | "scroll-snap" | undefined;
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
  /** The panel's extent when no animation runs, px. */
  extent: number;
  /** The animations of the settle in progress: the panel's first, then every effect's. */
  motions: Animation[];
  panelMotion: Animation | undefined;
  /** The close in progress or finished: resolves true when it reached its end. */
  closing: Promise<boolean> | undefined;
  /** Bumped by every stop, so a stale finish does nothing. */
  token: number;
  wasOpen: boolean;
  /** Open with no place to rest on yet: the panel is fully shown until the points resolve. */
  pendingOpen: boolean;
  pendingPlace: SnapPoint | undefined;
  measuring: boolean;
  /** The extent a finger gesture started from, and the travel it has made. */
  gestureFrom: number;
  travel: number;
  dragLive: boolean;
  /** The panel's own velocity, from its extent alone. */
  flick: (signal: PointerSignal) => { x: number; y: number };
  /** The velocity a swipe that dismisses carries into the closing spring, px/ms. */
  closeVelocity: number;
  /** The theme color as the document wrote it, restored when the drawer closes. */
  themeOriginal: string | undefined;
  /** The controlled place last seen, so a commit only settles on a change. */
  controlledId: string | undefined;
  /** A place a release asked for and the host has not confirmed yet. */
  awaiting: string | undefined;
  /** The panel size the resting translate was last written for. */
  lastSize: number;
  /** The configuration the panel's layout and driver were bound with. */
  configKey: string;
  layoutSide: SheetDirection | undefined;
  driverKey: string | undefined;
  outlets: readonly DrawerOutletEntry[];
  observer: ResizeObserver | undefined;
  detachDriver: (() => void) | undefined;
  detachKeys: (() => void) | undefined;
}

const engines = new WeakMap<object, Engine>();
/** Drawers in sheet mode that are open, bottom first. */
const openSheets: Engine[] = [];

/** The keyframes' easing sample count for a spring. */
const SPRING_STOPS = 48;
const REDUCED_FADE_MS = 150;
const REDUCED_SETTLE_MS = 200;
/** A release faster than this, px/ms, runs the spring with less damping. */
const FAST_RELEASE = 0.5;

/** The viewport's layout on each side: the bottom edge follows the on-screen keyboard. */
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

/** The space along the drawer's axis: the window's height or width. */
function containerOf(panel: HTMLElement, side: SheetDirection): number {
  const win = panel.ownerDocument.defaultView;
  const raw = win === null ? 0 : isVertical(side) ? win.innerHeight : win.innerWidth;
  return Number.isFinite(raw) ? raw : 0;
}

/** The root element's font size, which one rem is. */
function remOf(panel: HTMLElement): number {
  const win = panel.ownerDocument.defaultView;
  const size = win === null ? Number.NaN : parseFloat(win.getComputedStyle(panel.ownerDocument.documentElement).fontSize);
  return Number.isFinite(size) && size > 0 ? size : 16;
}

/** The sampled `linear()` easing of a spring from 0 to 1 that starts with `velocity` (progress per ms). */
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

function engineFor(ctx: DrawerEngineContext): Engine {
  const existing = engines.get(ctx.key);
  if (existing !== undefined) {
    existing.ctx = ctx;
    return existing;
  }
  const options = ctx.options();
  const side = options.side ?? "bottom";
  const created: Engine = {
    ctx,
    viewport: null,
    panel: null,
    backdrop: null,
    points: [],
    extent: closedExtent(side),
    motions: [],
    panelMotion: undefined,
    closing: undefined,
    token: 0,
    wasOpen: false,
    pendingOpen: false,
    pendingPlace: undefined,
    measuring: false,
    gestureFrom: 0,
    travel: 0,
    dragLive: false,
    flick: createVelocityTracker(),
    closeVelocity: 0,
    themeOriginal: undefined,
    controlledId: undefined,
    awaiting: undefined,
    lastSize: 0,
    configKey: "",
    layoutSide: undefined,
    driverKey: undefined,
    outlets: [],
    observer: undefined,
    detachDriver: undefined,
    detachKeys: undefined,
  };
  engines.set(ctx.key, created);
  return created;
}

/** The side the panel sits on, from the options. */
function sideOf(engine: Engine): SheetDirection {
  return engine.ctx.options().side ?? "bottom";
}

/** The panel's extent now: the animated value while a settle runs, the stored one otherwise. */
function liveExtent(engine: Engine): number {
  const panel = engine.panel;
  if (panel === null || engine.panelMotion === undefined) {
    return engine.extent;
  }
  const side = sideOf(engine);
  const parts = getComputedStyle(panel).translate.split(" ").map((part) => parseFloat(part));
  const offset = (isVertical(side) ? parts[1] : parts[0]) ?? Number.NaN;
  if (!Number.isFinite(offset)) {
    return engine.extent;
  }
  return sizeOf(panel, side) - closingSign(side) * offset;
}

/** The modal point's extent, or undefined. */
function modalAboveExtent(engine: Engine): number | undefined {
  const modalAbove = engine.ctx.options().modalAbove;
  if (modalAbove === undefined) {
    return undefined;
  }
  const panel = engine.panel;
  if (panel === null) {
    return undefined;
  }
  const raw = snapExtent(modalAbove, measureContext(panel, sideOf(engine)));
  return Number.isFinite(raw) ? raw : undefined;
}

/** The measurements a snap point resolves against, read from the panel. */
function measureContext(panel: HTMLElement, side: SheetDirection): { container: number; content: number; rem: number } {
  return { container: containerOf(panel, side), content: sizeOf(panel, side), rem: remOf(panel) };
}

/** The frame of an extent, for this engine's places. */
function frameAt(engine: Engine, extent: number): EffectFrame {
  return frameOf(engine.points, extent, modalAboveExtent(engine));
}

/** The outlets the options name now. */
function outletsOf(engine: Engine): readonly DrawerOutletEntry[] {
  return engine.ctx.options().outlets?.() ?? [];
}

/**
 * Everything one frame of this engine is drawn on. Only the top drawer drives the
 * drawers beneath it: each of them follows the top one's progress by its depth.
 */
function targetsOf(engine: Engine): EffectTargets {
  const last = openSheets.length - 1;
  const index = openSheets.indexOf(engine);
  const stacked: StackedPanel[] = [];
  if (index === last && last > 0) {
    openSheets.slice(0, last).forEach((below, at) => {
      if (below.panel !== null) {
        stacked.push({ element: below.panel, depth: last - at });
      }
    });
  }
  return { panel: engine.panel, backdrop: engine.backdrop, outlets: outletsOf(engine), stacked };
}

/** Writes the panel's translate and every effect for an extent, inline and without animation. */
function writeExtent(engine: Engine, extent: number): void {
  const panel = engine.panel;
  if (panel === null) {
    return;
  }
  const side = sideOf(engine);
  panel.style.translate = translateValue(side, offsetOf(side, sizeOf(panel, side), extent));
  writeFrame(targetsOf(engine), frameAt(engine, extent));
}

/** Stops every animation of the settle in progress and writes the extent it had reached. */
function stopMotion(engine: Engine): void {
  engine.token += 1;
  if (engine.motions.length === 0) {
    engine.closing = undefined;
    return;
  }
  const extent = liveExtent(engine);
  for (const motion of engine.motions) {
    motion.cancel();
  }
  engine.motions = [];
  engine.panelMotion = undefined;
  engine.closing = undefined;
  engine.extent = extent;
  writeExtent(engine, extent);
}

/** Sets the theme color to the page's own color darkened by the dim. */
function paintTheme(engine: Engine, dim: number): void {
  if (engine.ctx.options().themeColor !== true) {
    return;
  }
  const meta = themeMetaOf(engine.panel?.ownerDocument);
  if (meta === null) {
    return;
  }
  if (engine.themeOriginal === undefined) {
    engine.themeOriginal = meta.content;
  }
  const darkened = darkenColor(engine.themeOriginal, 0.2 * dim);
  if (darkened !== undefined) {
    meta.content = darkened;
  }
}

/** Restores the theme color the document had before the drawer painted it. */
function restoreTheme(engine: Engine): void {
  if (engine.themeOriginal === undefined) {
    return;
  }
  const meta = themeMetaOf(engine.panel?.ownerDocument);
  if (meta !== null) {
    meta.content = engine.themeOriginal;
  }
  engine.themeOriginal = undefined;
}

/**
 * Runs one motion from `from` to `to` extent. The panel's translate and every
 * effect change together, on one timing. Resolves true when the motion reached
 * its end, false when a stop or a newer motion cancelled it.
 */
function animate(engine: Engine, from: number, to: number, velocity: number, kind: "open" | "close" | "settle"): Promise<boolean> {
  stopMotion(engine);
  const panel = engine.panel;
  if (panel === null) {
    return Promise.resolve(false);
  }
  const side = sideOf(engine);
  const closing = kind === "close";
  const reduced = engine.ctx.options().reducedMotion ?? readReducedMotion(panel.ownerDocument);
  // Open and close fade with no slide when the page asks for reduced motion.
  const fade = reduced && kind !== "settle";
  const span = to - from;
  const normalised = span === 0 ? 0 : -velocity / span;
  const spring = drawerSpring({ fast: Math.abs(velocity) > FAST_RELEASE, reduced });
  const motion = springLinear(spring.stiffness, spring.damping, normalised);
  const timing = fade
    ? { duration: REDUCED_FADE_MS, easing: "linear" }
    : { duration: reduced ? REDUCED_SETTLE_MS : motion.duration, easing: motion.easing };
  const size = sizeOf(panel, side);
  const token = engine.token;
  const fromFrame = frameAt(engine, from);
  const toFrame = frameAt(engine, to);
  const targets = targetsOf(engine);

  engine.extent = to;
  // The end values are written first, so an animation that ends never jumps. A
  // fade out keeps the panel where it is until it has faded.
  panel.style.translate = translateValue(side, offsetOf(side, size, fade && closing ? from : to));
  writeFrame(targets, toFrame);
  if (typeof panel.animate !== "function") {
    // No Web Animations API here (jsdom, older engines): the final state is set at once.
    writeExtent(engine, to);
    if (closing) {
      restoreTheme(engine);
    } else {
      paintTheme(engine, toFrame.dim);
    }
    return Promise.resolve(true);
  }

  const panelMotion = fade
    ? panel.animate(
        [{ opacity: closing ? 1 : 0 }, { opacity: closing ? 0 : 1 }],
        { duration: timing.duration, easing: timing.easing, fill: "none" },
      )
    : panel.animate(
        [
          { translate: translateValue(side, offsetOf(side, size, from)) },
          { translate: translateValue(side, offsetOf(side, size, to)) },
        ],
        { duration: timing.duration, easing: timing.easing, fill: "none" },
      );
  const effects = animateTracks(trackFrames(targets, fromFrame, toFrame), timing);
  engine.panelMotion = panelMotion;
  engine.motions = [panelMotion, ...effects];
  if (!closing) {
    paintTheme(engine, toFrame.dim);
  }

  return new Promise<boolean>((resolve) => {
    panelMotion.finished.then(
      () => {
        if (token !== engine.token) {
          resolve(false);
          return;
        }
        for (const running of engine.motions) {
          running.cancel();
        }
        engine.motions = [];
        engine.panelMotion = undefined;
        engine.extent = to;
        writeExtent(engine, to);
        if (closing) {
          restoreTheme(engine);
        }
        resolve(true);
      },
      () => resolve(false),
    );
  });
}

/** Starts the closing motion, from wherever the panel is. */
function startClose(engine: Engine): void {
  const from = liveExtent(engine);
  const velocity = engine.closeVelocity;
  engine.closeVelocity = 0;
  engine.closing = animate(engine, from, closedExtent(sideOf(engine)), velocity, "close");
}

/** Recomputes the stack marks, and the depth each drawer beneath follows the top one by. */
function refreshNested(): void {
  const last = openSheets.length - 1;
  const top = openSheets[last];
  const topProgress = top === undefined ? 0 : frameAt(top, liveExtent(top)).progress;
  openSheets.forEach((engine, index) => {
    engine.ctx.api.setSheet({
      nested: index === last && index > 0,
      nestedOpen: index < last,
      stack: last - index,
    });
    engine.panel?.style.setProperty("--drawer-stack", index === last ? "0" : String((last - index) * topProgress));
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

/** The place a snap point names, or the first place when it names none. */
function placeIndexOf(points: readonly ResolvedSnapPoint[], wanted: SnapPoint | undefined): number {
  if (wanted === undefined) {
    return 0;
  }
  const index = snapIndexOf(points, String(wanted));
  return index < 0 ? 0 : index;
}

/** The controlled place, as an id, or undefined while the host does not control it. */
function controlledIdOf(engine: Engine): string | undefined {
  const held = engine.ctx.options().snapPoint;
  return held === undefined || held === null ? undefined : String(held);
}

/** Opens the panel from closed, or from wherever a closing motion has got to, to its resting place. */
function openSheet(engine: Engine): void {
  const panel = engine.panel;
  if (panel === null) {
    return;
  }
  measure(engine);
  const options = engine.ctx.options();
  const side = sideOf(engine);
  const wanted = engine.ctx.api.pendingSnap() ?? options.snapPoint ?? options.defaultSnapPoint;
  engine.ctx.api.clearPendingSnap();
  engine.wasOpen = true;
  engine.lastSize = sizeOf(panel, side);
  if (!openSheets.includes(engine)) {
    openSheets.push(engine);
  }
  if (engine.points.length === 0) {
    // Nothing to rest on yet: the panel shows in full until it can be measured.
    engine.pendingOpen = true;
    engine.pendingPlace = wanted ?? undefined;
    engine.ctx.api.setSheet({ points: [], resting: -1, restingId: "", interactive: false });
    stopMotion(engine);
    engine.extent = sizeOf(panel, side);
    writeExtent(engine, engine.extent);
    refreshNested();
    awaitMeasure(engine);
    return;
  }
  const index = placeIndexOf(engine.points, wanted);
  const place = engine.points[index]!;
  engine.ctx.api.setSheet({
    points: engine.points,
    resting: index,
    restingId: place.id,
    interactive: isInteractive(engine, place.extent),
  });
  refreshNested();
  animate(engine, liveExtent(engine), place.extent, 0, "open");
}

/** Whether the drawer rests at or below its modal point, where it is interactive. */
function isInteractive(engine: Engine, restingExtent: number): boolean {
  const modalAbove = modalAboveExtent(engine);
  return modalAbove !== undefined && restingExtent <= modalAbove + 0.5;
}

/** Resolves the points against the panel. */
function measure(engine: Engine): void {
  const panel = engine.panel;
  if (panel === null) {
    return;
  }
  const side = sideOf(engine);
  engine.points = resolveSnapPoints(engine.ctx.options().snapPoints ?? ["content"], measureContext(panel, side));
}

/** Tries to resolve the points on the next frames, while an open waits for a place to rest on. */
function awaitMeasure(engine: Engine): void {
  const win = engine.panel?.ownerDocument.defaultView;
  if (engine.measuring || win === null || win === undefined || typeof win.requestAnimationFrame !== "function") {
    return;
  }
  engine.measuring = true;
  win.requestAnimationFrame(() => {
    engine.measuring = false;
    if (!engine.pendingOpen || engine.panel === null || !engine.ctx.api.isOpen()) {
      return;
    }
    remeasure(engine, true);
    if (engine.pendingOpen) {
      awaitMeasure(engine);
    }
  });
}

/** Settles the panel on a place, with the reason a host reports. */
function settle(engine: Engine, index: number, reason: SnapReason | undefined, velocity: number): void {
  const panel = engine.panel;
  const point = engine.points[index];
  if (panel === null || point === undefined) {
    return;
  }
  const state = engine.ctx.get();
  const from = liveExtent(engine);
  let resting = index;
  if (reason !== undefined && point.id !== state.restingId) {
    const details = createDetails({ reason });
    engine.ctx.emit("onSnapPointChange", point.value, details);
    if (details.canceled) {
      // The host refused the place: the panel settles back where it was.
      resting = state.resting >= 0 ? state.resting : nearestSnapIndex(engine.points, from);
    } else if (controlledIdOf(engine) !== undefined) {
      confirmSnap(engine, point.id);
    }
  }
  const restingPoint = engine.points[resting];
  if (restingPoint === undefined) {
    return;
  }
  engine.ctx.api.setSheet({
    points: engine.points,
    resting,
    restingId: restingPoint.id,
    interactive: isInteractive(engine, restingPoint.extent),
  });
  animate(engine, from, restingPoint.extent, velocity, "settle");
}

/**
 * A host that controls the place is asked to confirm a release's place. If it has
 * not taken it by the next frame, the panel returns to the place the host holds.
 */
function confirmSnap(engine: Engine, id: string): void {
  engine.awaiting = id;
  const win = engine.panel?.ownerDocument.defaultView;
  if (win === null || win === undefined || typeof win.requestAnimationFrame !== "function") {
    return;
  }
  win.requestAnimationFrame(() => {
    if (engine.awaiting !== id) {
      return;
    }
    engine.awaiting = undefined;
    const held = controlledIdOf(engine);
    if (held === undefined || engine.panel === null) {
      return;
    }
    const index = snapIndexOf(engine.points, held);
    if (index >= 0 && engine.ctx.get().restingId !== held) {
      settle(engine, index, undefined, 0);
    }
  });
}

/**
 * A swipe asked to close. If the drawer is still open by the next frame, the
 * host refused it, and the panel springs back to its resting place.
 */
function confirmClose(engine: Engine): void {
  const win = engine.panel?.ownerDocument.defaultView;
  if (win === null || win === undefined || typeof win.requestAnimationFrame !== "function") {
    return;
  }
  win.requestAnimationFrame(() => {
    engine.closeVelocity = 0;
    if (engine.panel === null || !engine.ctx.api.isOpen() || engine.closing !== undefined) {
      return;
    }
    const resting = engine.ctx.get().resting;
    if (resting >= 0) {
      settle(engine, resting, undefined, 0);
    }
  });
}

/**
 * Re-resolves the points after the panel or the window changed, and keeps the
 * same place: its extent moves the panel, a size change rewrites the translate.
 * Reports a content resize only when the resting place itself moved.
 */
function remeasure(engine: Engine, silent: boolean): void {
  const panel = engine.panel;
  if (panel === null) {
    return;
  }
  const side = sideOf(engine);
  measure(engine);
  const points = engine.points;
  if (points.length === 0) {
    return;
  }
  const size = sizeOf(panel, side);
  if (engine.pendingOpen) {
    engine.pendingOpen = false;
    const wanted = engine.ctx.api.pendingSnap() ?? engine.pendingPlace;
    engine.ctx.api.clearPendingSnap();
    const index = placeIndexOf(points, wanted);
    const place = points[index]!;
    engine.lastSize = size;
    engine.ctx.api.setSheet({ points, resting: index, restingId: place.id, interactive: isInteractive(engine, place.extent) });
    refreshNested();
    animate(engine, liveExtent(engine), place.extent, 0, "settle");
    return;
  }
  const state = engine.ctx.get();
  let index = snapIndexOf(points, state.restingId);
  if (index < 0) {
    index = nearestSnapIndex(points, liveExtent(engine));
  }
  const place = points[index]!;
  const previous = state.points[state.resting]?.extent;
  const moved = previous !== place.extent;
  engine.ctx.api.setSheet({ points, resting: index, restingId: place.id, interactive: isInteractive(engine, place.extent) });
  if (moved) {
    if (!silent && previous !== undefined) {
      engine.ctx.emit("onSnapPointChange", place.value, createDetails({ reason: "content-resize" }));
    }
    engine.lastSize = size;
    animate(engine, liveExtent(engine), place.extent, 0, "settle");
    return;
  }
  if (size !== engine.lastSize) {
    engine.lastSize = size;
    if (engine.panelMotion === undefined) {
      writeExtent(engine, engine.extent);
    }
  }
}

/** The configuration the panel is laid out and driven by. A change of it is applied in place. */
function configKeyOf(engine: Engine): string {
  const options = engine.ctx.options();
  return JSON.stringify([sideOf(engine), options.snapPoints ?? ["content"], options.driver ?? "auto"]);
}

/** Applies a change of side, places or driver made while the drawer is mounted. */
function reconfigure(engine: Engine): void {
  const key = configKeyOf(engine);
  if (key === engine.configKey) {
    return;
  }
  engine.configKey = key;
  const side = sideOf(engine);
  if (side !== engine.layoutSide) {
    engine.layoutSide = side;
    if (engine.viewport !== null) {
      layoutViewport(engine.viewport, side);
    }
  }
  const driver = engine.ctx.options().driver ?? "auto";
  if (driver !== engine.driverKey && engine.panel !== null) {
    engine.driverKey = driver;
    engine.detachDriver?.();
    engine.detachDriver = attachPointerDriver(engine.panel, driverHost(engine));
  }
  remeasure(engine, true);
}

/** Keeps the outlets the drawer drives in step with the ones it is given. */
function syncOutlets(engine: Engine): void {
  const list = outletsOf(engine);
  const same = list.length === engine.outlets.length && list.every((entry, index) => entry.element === engine.outlets[index]?.element);
  if (same) {
    return;
  }
  engine.outlets = list;
  if (engine.motions.length === 0) {
    writeOutlets(list, frameAt(engine, engine.extent));
  }
}

/** The driver's host: a press catches the panel, a drag moves it, a release settles or closes it. */
function driverHost(engine: Engine): DrawerPointerHost {
  return {
    get side() {
      return sideOf(engine);
    },
    accepts: () => engine.points.length > 0 && engine.ctx.api.isOpen(),
    begin(time) {
      const caught = engine.motions.length > 0;
      const from = liveExtent(engine);
      if (caught) {
        stopMotion(engine);
      }
      engine.gestureFrom = from;
      engine.travel = 0;
      engine.flick = createVelocityTracker();
      engine.flick({ phase: "press", x: 0, y: -from, t: time } as unknown as PointerSignal);
      return caught;
    },
    started() {
      engine.dragLive = true;
      engine.ctx.api.setSheet({ dragging: true });
    },
    move(delta, target, time) {
      const panel = engine.panel;
      if (panel === null) {
        return;
      }
      const side = sideOf(engine);
      const vertical = isVertical(side);
      const options = engine.ctx.options();
      const body = scrollAreaOf(target, panel, vertical);
      if (body !== null) {
        const last = engine.points[engine.points.length - 1]?.extent ?? 0;
        const scroll = handoffScroll({
          scrollTop: vertical ? body.scrollTop : body.scrollLeft,
          scrollHeight: vertical ? body.scrollHeight : body.scrollWidth,
          clientHeight: vertical ? body.clientHeight : body.clientWidth,
          delta,
          room: Math.max(0, last - engine.extent),
          expandOnScroll: options.expandOnScroll !== false,
        });
        if (vertical) {
          body.scrollTop += scroll.scrollDelta;
        } else {
          body.scrollLeft += scroll.scrollDelta;
        }
        engine.travel -= scroll.extentDelta;
      } else {
        engine.travel += delta;
      }
      const extent = followExtent(engine);
      if (extent !== engine.extent) {
        engine.flick({ phase: "move", x: 0, y: -extent, t: time } as unknown as PointerSignal);
      }
      engine.extent = extent;
      writeExtent(engine, extent);
    },
    end(time) {
      const options = engine.ctx.options();
      const extent = liveExtent(engine);
      const sample = engine.flick({ phase: "release", x: 0, y: -extent, t: time } as unknown as PointerSignal);
      const velocity = Number.isFinite(sample.y) ? sample.y : 0;
      engine.extent = extent;
      const dragged = engine.dragLive;
      engine.dragLive = false;
      engine.ctx.api.setSheet({ dragging: false });
      if (!dragged) {
        // A press that never became a drag (a tap, or one that caught a motion)
        // is no dismissal: it settles to the nearest place.
        settle(engine, nearestSnapIndex(engine.points, extent), "swipe", 0);
        return;
      }
      const release = decideDrawerRelease({
        points: engine.points,
        extent,
        velocity,
        dismissible: canDismissByDrag(engine),
        ...(options.dismissThreshold === undefined ? {} : { dismissThreshold: options.dismissThreshold }),
      });
      if (release.action === "close") {
        engine.closeVelocity = velocity;
        engine.ctx.api.dismiss("swipe");
        confirmClose(engine);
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
      settle(engine, back, undefined, 0);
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

/** The handle's element inside the panel, if one is rendered. */
function handleOf(panel: HTMLElement, target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) {
    return null;
  }
  const handle = target.closest<HTMLElement>('[data-slot="drawer-handle"]');
  return handle !== null && panel.contains(handle) ? handle : null;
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

function reverseKey(key: string): string {
  const pairs: Record<string, string> = {
    ArrowUp: "ArrowDown",
    ArrowDown: "ArrowUp",
    ArrowLeft: "ArrowRight",
    ArrowRight: "ArrowLeft",
  };
  return pairs[key] ?? "";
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
  const side = sideOf(engine);
  const size = sizeOf(panel, side);
  const rest = engine.extent;
  panel.animate(
    [
      { translate: translateValue(side, offsetOf(side, size, rest)) },
      { translate: translateValue(side, offsetOf(side, size, rest - 12)) },
      { translate: translateValue(side, offsetOf(side, size, rest)) },
    ],
    { duration: 240, easing: "ease-out", fill: "none" },
  );
}

/** Lays the viewport out along its side: fixed, full screen, the panel aligned to its edge. */
function layoutViewport(viewport: HTMLElement, side: SheetDirection): void {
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
}

/** Binds the sheet's viewport: the layer's host, laid out to its side. */
export function bindDrawerViewport(viewport: HTMLElement, ctx: DrawerEngineContext): () => void {
  const engine = engineFor(ctx);
  engine.viewport = viewport;
  const saved = viewport.getAttribute("style");
  const side = sideOf(engine);
  layoutViewport(viewport, side);
  engine.layoutSide = side;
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
 * Binds the sheet's panel: the drag, the handle, the measurements, and the settles
 * the state asks for.
 */
export function bindDrawerSheetPanel(panel: HTMLElement, ctx: DrawerEngineContext): () => void {
  const engine = engineFor(ctx);
  engine.panel = panel;
  registerVariables(panel.ownerDocument);
  const saved = panel.getAttribute("style");
  panel.style.touchAction = "none";
  panel.style.pointerEvents = "auto";
  panel.style.position = "relative";
  panel.style.setProperty("--drawer-stack", "0");
  engine.configKey = configKeyOf(engine);
  engine.driverKey = engine.ctx.options().driver ?? "auto";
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
    const grow = growKey(sideOf(engine));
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
      remeasure(engine, false);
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
    engine.wasOpen = false;
    engine.pendingOpen = false;
    engine.driverKey = undefined;
    leaveStack(engine);
    restoreTheme(engine);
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

/** Binds the sheet's backdrop: its opacity follows the drawer's dim. */
export function bindDrawerBackdrop(backdrop: HTMLElement, ctx: DrawerEngineContext): () => void {
  const engine = engineFor(ctx);
  engine.backdrop = backdrop;
  if (engine.motions.length === 0) {
    backdrop.style.opacity = String(frameAt(engine, engine.extent).dim);
  }
  return () => {
    if (engine.backdrop === backdrop) {
      engine.backdrop = null;
    }
  };
}

/**
 * Reacts to a commit: an open starts the opening settle, and a change of the
 * configuration, of the controlled place or of the outlets is applied in place.
 */
export function syncDrawerSheet(ctx: DrawerEngineContext): void {
  const engine = engineFor(ctx);
  const open = ctx.api.isOpen();
  if (open && !engine.wasOpen && engine.panel !== null) {
    openSheet(engine);
    return;
  }
  if (!open || engine.panel === null) {
    return;
  }
  reconfigure(engine);
  // A host that controls the place moves the panel when the value changes, not on every commit.
  const id = controlledIdOf(engine);
  if (id !== engine.controlledId) {
    engine.controlledId = id;
    if (id !== undefined && !engine.dragLive) {
      const index = snapIndexOf(engine.points, id);
      if (index >= 0 && id !== ctx.get().restingId) {
        settle(engine, index, undefined, 0);
      }
    }
  }
  if (id !== undefined && engine.awaiting === id) {
    engine.awaiting = undefined;
  }
  syncOutlets(engine);
}

/**
 * Called when the drawer's exit starts, for the panel and for the backdrop. Both
 * share one closing motion, so they close together. `done` runs when it ends.
 */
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
  engine.wasOpen = false;
  if (engine.closing === undefined) {
    // The closing motion reads the stack, so it starts before the drawer leaves it.
    startClose(engine);
  }
  leaveStack(engine);
  const run = engine.closing;
  run?.then((ok) => {
    if (ok) {
      done();
    }
  });
  return () => {
    if (engine.closing === run) {
      stopMotion(engine);
    }
  };
}

/**
 * The element the layer promotes for a sheet panel: the viewport the panel sits in.
 * Read from the panel's own position, because the layer asks before the engine has
 * bound either element. Any other panel promotes itself.
 */
export function drawerLayerHost(panel: HTMLElement): HTMLElement | null {
  const parent = panel.parentElement;
  return parent instanceof HTMLElement && parent.dataset["slot"] === "drawer-viewport" ? parent : null;
}

/** The exit of the drawer whose api this is, for the presence to wait on. */
export function drawerExitMotion(api: object, element: HTMLElement, done: () => void): (() => void) | undefined {
  const engine = engines.get(api);
  return engine === undefined ? undefined : exitDrawerSheet(engine.ctx, element, done);
}

/**
 * Moves an open drawer to a place. Returns false when the drawer is not open and
 * measured, so the caller keeps the place for the next open instead.
 */
export function drawerSnapTo(api: object, point: SnapPoint): boolean {
  const engine = engines.get(api);
  if (engine === undefined || engine.panel === null || !engine.ctx.api.isOpen() || engine.points.length === 0) {
    return false;
  }
  const index = snapIndexOf(engine.points, String(point));
  if (index >= 0) {
    settle(engine, index, "imperative", 0);
  }
  return true;
}
