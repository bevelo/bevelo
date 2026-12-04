// The one module that touches the document on the kit's behalf.
//
// Layers, dismissal, focus, inertness, scrolling, announcements and the portal
// root all live here, because they are the parts of a UI that cannot be derived
// from props: only the document knows which element has focus, where a press
// landed, and where the next overlay may live. Keeping them behind one module
// means an SSR host or a test replaces the answers once instead of at every call
// site, and every helper below follows the same contract: it changes the
// document and returns a cleanup that restores exactly what it changed.
//
// Three decisions shape the rest:
//
// 1. Dismissal belongs to the top layer. An overlay never asks whether it is the
//    innermost one; the stack answers that, so Escape and outside presses cannot
//    dismiss two overlays at once.
// 2. Portalled content is still logically part of the component that rendered
//    it. `registerPortal` records the natural parent of every portalled node,
//    so a press inside one reads as inside even though the DOM says otherwise.
// 3. The page is the host's. Nothing here changes a style without remembering
//    what it was, and counted helpers (inert, scroll lock) only restore on the
//    last release.
//
// What this file keeps is the edge, not the decision. Which regions go inert,
// what locking the scrollbar costs in layout, when a focused region may pull
// focus back, and where focus goes when a popup closes are all answered by
// `foundation/platform` and `foundation/popups` as values over data; this module
// reads the document into that data and applies the answer. The split is the one
// the whole foundation follows — a decision that lives in a DOM helper is a
// decision nobody can test. The media query, the scrollbar gap and the inert walk
// therefore live in the foundation, with their own tests.
//
// Only one document is supported. An iframe host would need a document
// parameter on the layer and inert helpers; overlays do not run there today.
//
// @stable — follows semver.

import type { DismissReason } from "@bevelo/runtime";
import { ENDING_STYLE_ATTRIBUTE, STARTING_STYLE_ATTRIBUTE } from "./layer";
import type { LayerPhase } from "./layer";
import {
  applyInertRegions,
  focusPull,
  lockPageScroll,
  readMediaSnapshot,
  inputProfile,
} from "./foundation/platform";
import { decideFocusRestore } from "./foundation/popups";
import type { Cleanup } from "./signal";

const ESCAPE_KEYS = new Set(["Escape", "Esc"]);
/** The two channels the inert pass reads: the root the overlays live in, and the
 * live regions an announcement needs to stay reachable. They are the contract
 * between this module (which creates them) and `foundation/platform`'s adapter
 * (which classifies them), so the strings are stated in both and may not drift. */
const PORTAL_ROOT_ATTRIBUTE = "data-ui-layer-root";
const ANNOUNCER_ATTRIBUTE = "data-bevelo-announcer";
/** Hidden from sight, not from assistive technology: the opposite of what a
 * screen reader needs, which is why it is clip, never display:none. */
const ANNOUNCER_HIDDEN =
  "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0";

/** Why a layer was asked to dismiss. */
export type { DismissReason } from "@bevelo/runtime";

/**
 * What a dismissal callback may answer.
 *
 * `false` declines the dismissal: an outside press then continues to whatever
 * the user aimed at, and Escape is left unprevented so a host-level shortcut can
 * still see it. Anything else means "handled".
 */
export type DismissHandler = (reason: DismissReason, event: Event) => boolean | void;

export interface LayerOptions {
  /**
   * While a modal layer is open the rest of the page is inert and page scroll is
   * locked; releasing the layer restores both. A non-modal layer only sits on
   * the stack (a popover, a tooltip) and leaves the page interactive.
   */
  modal?: boolean;
  /**
   * Asked when this layer is the top one and Escape arrives, or when
   * `layer.dismiss` is called. It is not asked for outside presses: those are
   * delivered through `bindDismissals`, which knows the subtree to test.
   */
  onDismiss?: (reason: DismissReason) => boolean | void;
}

/** A handle on one entry of the layer stack. */
export interface Layer {
  /** Stable, increasing; useful for ordering work without comparing elements. */
  readonly id: number;
  /** Dismisses this layer directly, wherever it sits in the stack. Callers use
   * it when the component, not the user, decided to close. The event handed to
   * dismissals is synthetic because no gesture caused it. */
  dismiss(reason: DismissReason): void;
  /** Removes the layer and restores whatever opening it changed. Idempotent. */
  release(): void;
}

// ---------------------------------------------------------------------------
// Portal root
// ---------------------------------------------------------------------------

const createdRoots = new WeakMap<Document, HTMLElement>();
const overriddenRoots = new WeakMap<Document, HTMLElement>();

/**
 * The element portalled parts are appended to: one lazily created
 * `<div data-ui-layer-root>` per document, as the last child of body.
 *
 * A shared root rather than a per-overlay parent, because stacking order is
 * document order in the layer root and a per-overlay parent would need z-index
 * bookkeeping to reproduce it. The root is re-appended when the host emptied
 * body: that is a host choice we should follow, not a detached page.
 */
export function layerRoot(doc: Document = document): HTMLElement {
  const override = overriddenRoots.get(doc);
  if (override) {
    return override;
  }
  const existing = createdRoots.get(doc);
  if (existing?.isConnected) {
    return existing;
  }
  const root = existing ?? doc.createElement("div");
  if (!existing) {
    root.setAttribute(PORTAL_ROOT_ATTRIBUTE, "");
    createdRoots.set(doc, root);
  }
  (doc.body ?? doc.documentElement).append(root);
  return root;
}

/**
 * The layer root when one already exists, without creating it.
 *
 * Read paths — part resolution, dismissal scans — must not materialize the
 * portal container just to look inside it, so they ask this instead of
 * `layerRoot`, which appends the element on first call.
 */
export function existingLayerRoot(doc: Document): HTMLElement | undefined {
  const override = overriddenRoots.get(doc);
  if (override) {
    return override;
  }
  const existing = createdRoots.get(doc);
  return existing?.isConnected ? existing : undefined;
}

/**
 * Points the portal root at a host-supplied element (a shadow root's container,
 * a test container). `undefined` restores the default body-level root.
 */
export function setLayerRoot(root: HTMLElement | undefined): void {
  const doc = root ? root.ownerDocument : document;
  if (root) {
    overriddenRoots.set(doc, root);
  } else {
    overriddenRoots.delete(doc);
  }
}

const portalOwners = new WeakMap<Element, Element>();

/**
 * Records the natural parent of a portalled node. The renderer calls this; a
 * component never should.
 *
 * Once a description is appended to the layer root the DOM cannot answer "which
 * component owns this", so dismissal keeps the answer here. `null` forgets the
 * node, which is what removal does.
 */
export function registerPortal(node: Element, owner: Element | null): void {
  if (owner) {
    portalOwners.set(node, owner);
  } else {
    portalOwners.delete(node);
  }
}

/**
 * The element a portalled node was rendered from, if it is one.
 *
 * Part resolution and dismissal both need "which component does this node
 * belong to" for elements that no longer sit in their owner's subtree; the
 * DOM cannot answer it once the node lives under the layer root, so the
 * answer lives here.
 */
export function portalOwnerOf(node: Element): Element | undefined {
  return portalOwners.get(node);
}

// ---------------------------------------------------------------------------
// Layer stack
// ---------------------------------------------------------------------------

// The order lives here, not in `foundation/popups`' `createLayerStack`, because a
// layer is an element with listeners in this document and every question is asked
// from inside one of those listeners. The foundation models the same order as
// data for a host that does not hold elements; going through it would put a
// translation between each question and its answer, and the verdict it does not
// model is the one this module promises: "the handler returned false, so the key
// is left unprevented for the page". A decision module that cannot say "deferred"
// would silently turn that into "consumed".
interface LayerRecord {
  readonly id: number;
  readonly element: HTMLElement;
  readonly doc: Document;
  readonly options: LayerOptions;
  readonly handlers: Set<DismissHandler>;
  readonly restores: (() => void)[];
  released: boolean;
}

const stack: LayerRecord[] = [];
let sequence = 0;

interface EscapeBinding {
  readonly handler: (event: KeyboardEvent) => void;
  count: number;
}

const escapeBindings = new WeakMap<Document, EscapeBinding>();

function topRecord(doc: Document): LayerRecord | undefined {
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    const record = stack[index];
    if (record && !record.released && record.doc === doc) {
      return record;
    }
  }
  return undefined;
}

function acquireEscapeListener(doc: Document): void {
  const existing = escapeBindings.get(doc);
  if (existing) {
    existing.count += 1;
    return;
  }
  const handler = (event: KeyboardEvent): void => {
    dispatchEscape(doc, event);
  };
  // Bubble phase on purpose: a focused control inside the top layer may handle
  // Escape first (preventDefault) and the layer must not also close.
  doc.addEventListener("keydown", handler);
  escapeBindings.set(doc, { handler, count: 1 });
}

function releaseEscapeListener(doc: Document): void {
  const binding = escapeBindings.get(doc);
  if (!binding) {
    return;
  }
  binding.count -= 1;
  if (binding.count > 0) {
    return;
  }
  doc.removeEventListener("keydown", binding.handler);
  escapeBindings.delete(doc);
}

function dispatchEscape(doc: Document, event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  if (!ESCAPE_KEYS.has(event.key)) {
    return;
  }
  const top = topRecord(doc);
  if (!top) {
    return;
  }
  if (dismissRecord(top, "escape-key", event)) {
    event.preventDefault();
  }
}

function dismissRecord(record: LayerRecord, reason: DismissReason, event: Event): boolean {
  if (record.released) {
    return false;
  }
  for (const handler of [...record.handlers]) {
    if (handler(reason, event) !== false) {
      return true;
    }
  }
  const callback = record.options.onDismiss;
  if (callback) {
    return callback(reason) !== false;
  }
  return false;
}

function releaseRecord(record: LayerRecord): void {
  if (record.released) {
    return;
  }
  record.released = true;
  const index = stack.indexOf(record);
  if (index !== -1) {
    stack.splice(index, 1);
  }
  record.handlers.clear();
  const restores = [...record.restores];
  record.restores.length = 0;
  for (let cursor = restores.length - 1; cursor >= 0; cursor -= 1) {
    const restore = restores[cursor];
    if (restore) {
      restore();
    }
  }
  releaseEscapeListener(record.doc);
}

/**
 * Puts an element on the layer stack, bottom to top.
 *
 * This registers the document's Escape listener (one per document, shared by
 * every layer, installed on demand) and, for a modal layer, makes the rest of
 * the page inert and locks page scroll until the layer is released. The
 * alternative — each overlay installing its own Escape listener and asking
 * "am I topmost?" — makes every overlay aware of every other.
 */
function pushRecord(element: HTMLElement, options: LayerOptions): LayerRecord {
  const doc = element.ownerDocument;
  const record: LayerRecord = {
    id: (sequence += 1),
    element,
    doc,
    options,
    handlers: new Set(),
    restores: [],
    released: false,
  };
  stack.push(record);
  acquireEscapeListener(doc);
  if (options.modal === true) {
    record.restores.push(setInertOuter(true, [element], doc));
    record.restores.push(lockScroll(doc));
  }
  return record;
}

export function pushLayer(element: HTMLElement, options: LayerOptions = {}): Layer {
  const record = pushRecord(element, options);
  return {
    id: record.id,
    dismiss(reason) {
      // A synthetic event: programmatic dismissal has no gesture behind it, but
      // a dismissal callback is promised an event.
      dismissRecord(record, reason, new Event("dismiss"));
    },
    release() {
      releaseRecord(record);
    },
  };
}

/** The stacked elements, bottom to top (optionally scoped to `doc`). */
export function layers(doc?: Document): readonly HTMLElement[] {
  const records = doc === undefined ? stack : stack.filter((record) => record.doc === doc);
  return records.map((record) => record.element);
}

/** Whether this element is the top layer of its document. */
export function isTopLayer(element: HTMLElement): boolean {
  return topRecord(element.ownerDocument)?.element === element;
}

/** Whether this runtime supports the native HTML Popover Top Layer (`popover="manual"`). */
export function supportsTopLayer(): boolean {
  return typeof HTMLElement !== "undefined" && typeof HTMLElement.prototype.showPopover === "function";
}

const POPOVER_RESET_ID = "bevelo-popover-reset";
const POPOVER_RESET_CSS =
  "@layer bevelo { :where([popover][data-bevelo-top-layer]) { inset: auto; width: auto; height: auto; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; overflow: visible; color: inherit; background: none; } }";

function ensurePopoverReset(doc: Document): void {
  if (doc.getElementById(POPOVER_RESET_ID) !== null) {
    return;
  }
  const container = doc.head ?? doc.documentElement;
  if (container === null) {
    return;
  }
  const style = doc.createElement("style");
  style.id = POPOVER_RESET_ID;
  style.textContent = POPOVER_RESET_CSS;
  container.prepend(style);
}

/**
 * Promotes a connected overlay element into the browser's Top Layer via
 * `popover="manual"` + `showPopover()` when supported, returning a cleanup that
 * hides and restores the element's prior `popover` attribute.
 */
export function promoteTopLayer(element: HTMLElement): () => void {
  if (!supportsTopLayer() || !element.isConnected) {
    return () => {};
  }
  ensurePopoverReset(element.ownerDocument);
  const el = element as HTMLElement & { showPopover(): void; hidePopover(): void };
  const hadPopover = element.hasAttribute("popover");
  const previousPopover = element.getAttribute("popover");
  element.setAttribute("data-bevelo-top-layer", "");
  if (previousPopover !== "manual") {
    element.setAttribute("popover", "manual");
  }
  try {
    if (!element.matches(":popover-open")) {
      el.showPopover();
    }
  } catch {
    // Ignore when detached or forbidden by an ancestor environment.
  }
  return () => {
    try {
      if (element.matches(":popover-open")) {
        el.hidePopover();
      }
    } catch {
      // Ignore when already detached.
    }
    element.removeAttribute("data-bevelo-top-layer");
    if (!hadPopover) {
      element.removeAttribute("popover");
    } else if (previousPopover !== null && previousPopover !== "manual") {
      element.setAttribute("popover", previousPopover);
    }
  };
}

// ---------------------------------------------------------------------------
// Layer presence: entering and exiting
// ---------------------------------------------------------------------------
//
// Stylesheets select `[data-starting-style]` and `[data-ending-style]` to mean "this layer is on its way in or out". That is
// only observable if a closing layer is still in the document for a moment, which
// a synchronous mount/unmount never gives it.
//
// Three decisions hold the contract together:
//
// 1. The attributes are part of the description, not a DOM write. A component
//    keeps a `LayerPhase` signal and renders the attributes from it, so a patch
//    during the exit cannot wipe them and an adapter sees them in the markup.
//    This module only decides *when* the phase changes. The one exception is a
//    list item's entry (a toast that has just appeared): there is no state the
//    view could have rendered the "new" from, so `beginEnter` writes that one
//    attribute directly.
// 2. The phase ends when the layer's own animations finish, measured through the
//    Web Animations API, or after a timeout when the environment cannot report
//    them (jsdom, an older engine) or they never finish. Nothing here reads a
//    clock: a test advances the timeout it controls.
// 3. Reduced motion collapses both paths to one frame. The user asked for no
//    movement; the attributes still appear and clear, so a stylesheet keyed on
//    them cannot leave a layer in its "ending" look.

export { ENDING_STYLE_ATTRIBUTE, STARTING_STYLE_ATTRIBUTE } from "./layer";
export type { LayerPhase } from "./layer";

/**
 * How long a close may be deferred when the environment cannot report its
 * animations (jsdom) or an animation never finishes. 200 ms is a short close, so a
 * leaking attribute cannot outlive a frame the user can see by more than that.
 */
export const PRESENCE_TIMEOUT = 200;

/**
 * The reduced-motion answer for a document.
 *
 * The answer is the platform foundation's media snapshot, read through its own
 * adapter: this module does not open a media query itself, because a component
 * that asks `matchMedia` is a component that can disagree with the one next to
 * it about the same frame. A document with no window, or a window that cannot be
 * asked, is not a document that says "no motion" — it is a document that cannot
 * answer, and the snapshot's fallback (no preference expressed) is what it
 * reports.
 */
export function prefersReducedMotion(doc: Document = document): boolean {
  const view = doc.defaultView;
  return view === null ? false : readMediaSnapshot(view).reducedMotion;
}

/**
 * Whether the current device offers a hover-capable pointer.
 *
 * This is a DOM fact, not primitive policy: adapters read it here and pass the
 * answer into overlays as input. A missing or unanswerable window reports false,
 * which keeps a hover-only affordance closed when nobody can prove hover exists.
 */
export function hoverCapability(
  view: Window | undefined = typeof window === "undefined" ? undefined : window,
): boolean {
  return view !== undefined && inputProfile(readMediaSnapshot(view)).hovers;
}

/** Runs `run` one frame later. A missing `requestAnimationFrame` (jsdom
 * without `pretendToBeVisual`, a worker) falls back to a task. */
function nextFrame(doc: Document, run: () => void): Cleanup {
  const view = doc.defaultView;
  if (view && typeof view.requestAnimationFrame === "function") {
    const frame = view.requestAnimationFrame(() => run());
    return () => view.cancelAnimationFrame(frame);
  }
  const timer = setTimeout(run, 0);
  return () => clearTimeout(timer);
}

/**
 * Runs `run` after the next painted frame.
 *
 * A `requestAnimationFrame` callback still runs before paint, so a style change
 * cleared there is never seen — and a transition whose start style was never
 * painted does not run. The task after the frame is what guarantees one paint:
 * a frame, then a task.
 */
function afterPaint(doc: Document, run: () => void): Cleanup {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancelFrame = nextFrame(doc, () => {
    timer = setTimeout(run, 0);
  });
  return () => {
    cancelFrame();
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  };
}

/** Parses a comma-separated time list ("0s, 150ms") into seconds; NaN when the
 * environment reports no computed style (jsdom). */
function times(value: string): number[] {
  return value.split(",").map((part) => {
    const text = part.trim();
    const number = Number.parseFloat(text);
    if (!Number.isFinite(number)) {
      return Number.NaN;
    }
    return text.endsWith("ms") ? number / 1000 : number;
  });
}

/** The longest duration+delay pair in a CSS time list, in milliseconds. */
function longestOf(durations: string, delays: string): number {
  const values = times(durations);
  const waits = times(delays);
  let longest = 0;
  for (let index = 0; index < values.length; index += 1) {
    const duration = values[index];
    const delay = waits[index % Math.max(1, waits.length)];
    if (duration === undefined || !Number.isFinite(duration)) {
      continue;
    }
    const wait = delay === undefined || !Number.isFinite(delay) ? 0 : delay;
    longest = Math.max(longest, duration + wait);
  }
  return Math.round(longest * 1000);
}

/**
 * The motion the element's computed style declares, in milliseconds, or
 * `undefined` when the environment cannot say.
 *
 * `undefined` is not zero: jsdom reports empty computed styles, and an unknown
 * duration must still be given a chance to animate, which is why a close there
 * waits out {@link PRESENCE_TIMEOUT}. A browser always resolves the properties,
 * so "0" genuinely means "no stylesheet animates this element".
 */
function declaredMotion(element: HTMLElement): number | undefined {
  const view = element.ownerDocument.defaultView;
  const style = view?.getComputedStyle(element);
  if (!style || (style.transitionDuration === "" && style.animationDuration === "")) {
    return undefined;
  }
  return Math.max(
    longestOf(style.transitionDuration, style.transitionDelay),
    longestOf(style.animationDuration, style.animationDelay),
  );
}

/** How long the timeouts may last: a declared motion raises the floor, never
 * lowers it, so a 400 ms transition gets 400 ms and a leaked 5 ms one still
 * cannot hide a layer before it finished. */
function waitFor(element: HTMLElement, timeout: number): number {
  const motion = declaredMotion(element);
  return motion === undefined ? timeout : Math.max(timeout, motion + 50);
}

export interface SettleOptions {
  /** Longest the wait may last, in ms. Defaults to {@link PRESENCE_TIMEOUT}. */
  timeout?: number;
  /** The host's reduced-motion answer; omitted, the document's media query decides. */
  reducedMotion?: boolean;
}

/**
 * Runs `done` once the element's running animations have finished, after the
 * exit has been painted.
 *
 * The wait is armed after a paint on purpose: read inside the same task as the
 * attribute change, `getAnimations()` does not see the transition that change
 * started, and a settle scheduled from it would cut the animation short.
 *
 * The fallbacks, in order: reduced motion settles on the next frame; an
 * environment without `getAnimations` (jsdom) settles on the timeout, so a test
 * can advance it rather than hang; an element with no animations at all settles
 * on the next frame rather than waiting out a timer nobody needs. The returned
 * cleanup cancels all of them, which is what an interrupted exit calls.
 */
export function whenSettled(
  element: HTMLElement,
  done: () => void,
  options: SettleOptions = {},
): Cleanup {
  const doc = element.ownerDocument;
  const timeout =
    Number.isFinite(options.timeout) && (options.timeout ?? -1) >= 0
      ? (options.timeout as number)
      : PRESENCE_TIMEOUT;
  let finished = false;
  let cancelWait: Cleanup | undefined;

  const finish = (): void => {
    if (finished) {
      return;
    }
    finished = true;
    cancelWait?.();
    cancelWait = undefined;
    done();
  };

  const cleanup = (): void => {
    finished = true;
    cancelWait?.();
    cancelWait = undefined;
  };

  if (options.reducedMotion ?? prefersReducedMotion(doc)) {
    // The preference was answered without reading the animation: one frame is
    // the whole exit.
    cancelWait = nextFrame(doc, finish);
    return cleanup;
  }

  if (typeof element.getAnimations !== "function") {
    // The environment cannot report animations, so the documented fallback is
    // the timer; a test advances it, and it can never hang.
    const timer = setTimeout(finish, timeout);
    cancelWait = () => clearTimeout(timer);
    return cleanup;
  }

  cancelWait = afterPaint(doc, () => {
    cancelWait = undefined;
    if (finished) {
      return;
    }
    const animations = element.getAnimations({ subtree: true });
    if (animations.length === 0) {
      // Nothing is animating, so there is nothing to watch; hide on the frame
      // after the ending style was painted rather than wait out the timeout.
      cancelWait = nextFrame(doc, finish);
      return;
    }
    // The timeout is the safety net: a paused, stuck or infinitely looping
    // animation reports finished never, and a layer must not stay up forever.
    const timer = setTimeout(finish, waitFor(element, timeout));
    cancelWait = () => clearTimeout(timer);
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(
      finish,
      finish,
    );
  });
  return cleanup;
}

/**
 * Starts an element's entry: `data-starting-style` for one painted frame.
 *
 * The attribute has to be *seen* once — it is the style a transition starts
 * from — so it is cleared after the frame that painted it. Returns a cleanup
 * that clears it early, for an element removed mid-entry.
 */
export function beginEnter(element: HTMLElement): Cleanup {
  element.removeAttribute(ENDING_STYLE_ATTRIBUTE);
  element.removeAttribute("inert");
  element.setAttribute(STARTING_STYLE_ATTRIBUTE, "");
  return afterPaint(element.ownerDocument, () => {
    element.removeAttribute(STARTING_STYLE_ATTRIBUTE);
  });
}

/** What a layer's presence helper exposes. */
export interface LayerPresence {
  /**
   * Reconciles the phase with the layer's current open state. It does nothing
   * when the open state is the one it last acted on, so a caller may run it as
   * often as it likes.
   *
   * Call it when the open state changes, before the renderer commits it: the
   * phase then reaches the same render as the open value, and the closing
   * render already carries the exit instead of `hidden`. A renderer that
   * commits first hides the layer, and any style read before the next commit
   * (a focus move, a top-layer change, this helper's own motion check) records
   * it as `display: none`, which a CSS transition cannot start from. Call it
   * after every patch too, from the layer element's `ref`, for a host that has
   * no hook on the state change.
   */
  update(): void;
  /** Stops pending timers and clears the attributes this helper set. */
  stop(): void;
}

export interface LayerPresenceOptions {
  /** Reads whether the layer should be showing; called from {@link LayerPresence.update}. */
  isOpen(): boolean;
  /** Receives every phase change; the component stores it in a signal its view
   * renders the attributes and `hidden` from. */
  phase(next: LayerPhase): void;
  /** Longest a close may wait, in ms. Defaults to {@link PRESENCE_TIMEOUT}. */
  timeout?: number;
  /** The host's reduced-motion answer; omitted, the document's media query decides. */
  reducedMotion?: () => boolean;
}

/**
 * Binds a layer element's open/closed state to its entry and exit phases.
 *
 * The element is not written to here: the phase the component stores is what its
 * view renders, so `data-starting-style`, `data-ending-style`, `inert` and the
 * deferred `hidden` all survive a patch during the exit (a host re-render would
 * otherwise hide the layer halfway through its own animation).
 *
 * A stylesheet that declares no motion for the closed layer gets a one-frame
 * exit: the motion is read on the frame after the close, since only the closed
 * element shows what the closed state animates. An environment that cannot say
 * what its stylesheets declare (jsdom) gets the timeout, so the lifecycle stays
 * testable.
 */
export function bindLayerPresence(
  element: HTMLElement,
  options: LayerPresenceOptions,
): LayerPresence {
  const doc = element.ownerDocument;
  const timeout = options.timeout;
  // The state the helper last acted on. Seeded from the layer's first render, so
  // a layer mounted open (a `defaultOpen`, a server-rendered panel) does not play
  // an entry: it was there with the page, and an animation from nothing would be
  // a fabricated one.
  let open = options.isOpen();
  let cancel: Cleanup | undefined;

  const clear = (): void => {
    cancel?.();
    cancel = undefined;
  };

  const enter = (): void => {
    clear();
    options.phase("entering");
    cancel = afterPaint(doc, () => {
      cancel = undefined;
      options.phase("idle");
    });
  };

  const exit = (): void => {
    clear();
    const reduced = options.reducedMotion?.() ?? prefersReducedMotion(doc);
    options.phase("exiting");
    const settle = (): void => {
      cancel = whenSettled(
        element,
        () => {
          cancel = undefined;
          options.phase("idle");
        },
        { ...(timeout === undefined ? {} : { timeout }), reducedMotion: reduced },
      );
    };
    if (declaredMotion(element) === undefined) {
      // The environment cannot say what animates; the settle's timeout decides.
      settle();
      return;
    }
    // The motion is read on the next frame, once the closing render has
    // committed: a stylesheet often animates the closed state itself
    // (`[data-state=closed] { animation: … }`), which the open element cannot show.
    cancel = nextFrame(doc, () => {
      cancel = undefined;
      if (declaredMotion(element) === 0) {
        // Nothing animates the closed element: there is no exit to wait for.
        options.phase("idle");
        return;
      }
      settle();
    });
  };

  return {
    update(): void {
      const next = options.isOpen();
      if (next === open) {
        return;
      }
      open = next;
      if (next) {
        enter();
      } else {
        exit();
      }
    },
    stop(): void {
      clear();
      element.removeAttribute(STARTING_STYLE_ATTRIBUTE);
      element.removeAttribute(ENDING_STYLE_ATTRIBUTE);
      element.removeAttribute("inert");
    },
  };
}

// ---------------------------------------------------------------------------
// Dismissal
// ---------------------------------------------------------------------------

/** The real target of an event. `event.target` is retargeted to the shadow host
 * for a press inside a shadow tree; the composed path still names the node the
 * user actually hit. */
function composedTarget(event: Event): Node | null {
  if (typeof event.composedPath === "function") {
    const first = event.composedPath()[0];
    if (first instanceof Node) {
      return first;
    }
  }
  return event.target instanceof Node ? event.target : null;
}

function parentOrShadowHost(element: Element): Element | null {
  const parent = element.parentElement;
  if (parent) {
    return parent;
  }
  const root = element.getRootNode();
  if (typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot) {
    return root.host;
  }
  return null;
}

/** Walks the logical ancestry: a portalled node's owner first, then its parent. */
function isInside(record: LayerRecord, event: Event): boolean {
  const target = composedTarget(event);
  let current: Element | null = target instanceof Element ? target : (target?.parentElement ?? null);
  while (current) {
    if (current === record.element) {
      return true;
    }
    current = portalOwners.get(current) ?? parentOrShadowHost(current);
  }
  if (typeof event.composedPath === "function") {
    return event.composedPath().includes(record.element);
  }
  return false;
}

/**
 * Binds Escape and outside-press dismissal to one element.
 *
 * The element is the boundary: a press inside it (or inside a node portalled
 * from it) is not an outside press. When the element is already a layer this
 * adds a dismissal handler to it instead of stacking a second entry, so an
 * overlay that used `pushLayer` for modal behaviour keeps one place in the
 * stack.
 *
 * Escape is delivered only when this element is the top layer. An outside press
 * is likewise handled only by the top layer, so a press can never dismiss an
 * overlay and the one beneath it in the same gesture.
 */
export function bindDismissals(
  element: HTMLElement,
  onDismiss: (reason: DismissReason, event: Event) => boolean | void,
): () => void {
  const doc = element.ownerDocument;
  const existing = stack.find((record) => !record.released && record.element === element);
  const record = existing ?? pushRecord(element, {});
  const handler: DismissHandler = (reason, event) => onDismiss(reason, event);
  record.handlers.add(handler);

  const onPointerDown = (event: PointerEvent): void => {
    if (event.defaultPrevented) {
      return;
    }
    if (topRecord(doc) !== record) {
      return;
    }
    if (isInside(record, event)) {
      return;
    }
    if (!dismissRecord(record, "outside-press", event)) {
      // Declined: the press belongs to whatever the user aimed at.
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  // Capture so the press can be swallowed before it reaches the page beneath a
  // modal overlay; a dismissal that declines leaves it untouched.
  doc.addEventListener("pointerdown", onPointerDown, true);

  return () => {
    doc.removeEventListener("pointerdown", onPointerDown, true);
    record.handlers.delete(handler);
    if (!existing) {
      releaseRecord(record);
    }
  };
}

// ---------------------------------------------------------------------------
// Focus
// ---------------------------------------------------------------------------

/** The elements the APG treats as tabbable, before filtering. */
const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button",
  "input",
  "select",
  "textarea",
  "iframe",
  "object",
  "embed",
  "summary",
  "audio[controls]",
  "video[controls]",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]",
].join(",");

function isDisabledForFocus(element: HTMLElement): boolean {
  // The kit expresses "disabled but still focusable" as aria-disabled, so it has
  // to count here as well as the native attribute.
  if (element.getAttribute("aria-disabled") === "true") {
    return true;
  }
  try {
    return element.matches(":disabled");
  } catch {
    // An engine without :disabled support; nothing else declares disabledness.
    return false;
  }
}

function isRendered(element: HTMLElement): boolean {
  if (!element.isConnected) {
    return false;
  }
  const view = element.ownerDocument.defaultView;
  let node: Element | null = element;
  while (node) {
    if (node.hasAttribute("hidden") || node.hasAttribute("inert")) {
      return false;
    }
    if (node.getAttribute("aria-hidden") === "true") {
      return false;
    }
    const style = view?.getComputedStyle(node);
    if (style) {
      // display is not inherited, so every ancestor has to be checked; visibility
      // is inherited, but jsdom reports it the same way and one walk serves both.
      if (style.display === "none") {
        return false;
      }
      if (style.visibility === "hidden" || style.visibility === "collapse") {
        return false;
      }
    }
    node = parentOrShadowHost(node);
  }
  // The conventional `offsetParent !== null` test is deliberately absent: jsdom
  // never implements offsetParent, and a position:fixed element has a null
  // offsetParent in a real browser, so that test would hide exactly the content
  // overlays are made of. Computed style is what a stylesheet actually says.
  return true;
}

function deepActiveElement(doc: Document): Element | null {
  let current = doc.activeElement;
  while (current !== null && "shadowRoot" in current && current.shadowRoot?.activeElement) {
    current = current.shadowRoot.activeElement;
  }
  return current;
}

function composedContains(root: Node, target: Node): boolean {
  let current: Node | null = target;
  while (current !== null) {
    if (current === root) {
      return true;
    }
    if (current instanceof Element) {
      current = parentOrShadowHost(current);
    } else {
      const parent: Node | null = current.parentNode;
      if (parent !== null) {
        current = parent;
      } else {
        const rootNode = current.getRootNode();
        current =
          typeof ShadowRoot !== "undefined" && rootNode instanceof ShadowRoot
            ? rootNode.host
            : null;
      }
    }
  }
  return false;
}

/**
 * The element the document has focus in, or null.
 *
 * Components ask this instead of reading `document.activeElement` themselves:
 * this module is the one place that knows which document a tree belongs to, and
 * a component reading the global would be wrong inside a shadow root or an
 * iframe the platform was pointed at.
 */
export function activeElement(doc: Document = document): Element | null {
  return doc.activeElement;
}

/**
 * Whether an element is the focused one, or carries focus itself.
 *
 * `matches(":focus")` covers the case `activeElement` cannot: inside a shadow
 * tree `activeElement` is the shadow host, so the node that actually has focus
 * is only visible to the selector.
 */
export function isFocused(element: Element): boolean {
  return element.ownerDocument.activeElement === element || element.matches(":focus");
}

function collectFocusables(container: Element | ShadowRoot, out: HTMLElement[]): void {
  const rawChildren = container.children as unknown;
  const children: Iterable<Element> =
    rawChildren !== undefined &&
    rawChildren !== null &&
    typeof (rawChildren as { [Symbol.iterator]?: unknown })[Symbol.iterator] === "function"
      ? (rawChildren as Iterable<Element>)
      : Array.from(container.childNodes).filter((node): node is Element => node.nodeType === 1);
  for (const child of children) {
    if (
      child.hasAttribute("hidden") ||
      child.hasAttribute("inert") ||
      child.getAttribute("aria-hidden") === "true"
    ) {
      continue;
    }
    if (child instanceof HTMLElement && child.matches(FOCUSABLE_SELECTOR)) {
      if (child.tabIndex >= 0 && !isDisabledForFocus(child) && isRendered(child)) {
        out.push(child);
      }
    }
    if (child.shadowRoot) {
      collectFocusables(child.shadowRoot, out);
    }
    collectFocusables(child, out);
  }
}

/**
 * The tabbable elements inside a root, in document order.
 *
 * Tabbable, not merely focusable: tabindex -1 is skipped (it is focusable
 * programmatically, which is what an overlay root and its items use), hidden,
 * inert, aria-hidden and disabled elements are skipped, and a native control's
 * browser-imposed tabindex is respected.
 */
export function focusables(root: Element): HTMLElement[] {
  const found: HTMLElement[] = [];
  if (root.shadowRoot) {
    collectFocusables(root.shadowRoot, found);
  }
  collectFocusables(root, found);
  return found;
}

function canReceiveFocus(element: Element): element is HTMLElement {
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  if (element.hasAttribute("tabindex")) {
    return true;
  }
  const editable = element.getAttribute("contenteditable");
  return editable !== null && editable !== "false";
}

export interface FocusFirstOptions {
  /** Focused when the root contains nothing tabbable (a fallback button, or the
   * overlay's own trigger when focus cannot go inside). */
  fallback?: HTMLElement;
}

/**
 * Focuses the first tabbable descendant, else the fallback, else the root when
 * the root itself opted into focus with a tabindex. Returns what it focused, so
 * a caller can report "focus could not enter" without reading activeElement.
 *
 * The root is a last resort rather than the first choice: a dialog root with
 * tabindex -1 is where focus goes only when there is nothing inside it.
 */
export function focusFirst(
  root: Element,
  options: FocusFirstOptions = {},
): HTMLElement | undefined {
  const target =
    focusables(root)[0] ?? options.fallback ?? (canReceiveFocus(root) ? root : undefined);
  if (!target) {
    return undefined;
  }
  target.focus();
  return target;
}

interface TrapRecord {
  readonly root: HTMLElement;
  readonly doc: Document;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onFocusIn: (event: FocusEvent) => void;
}

/**
 * The active traps, outermost first: the order their layers opened in.
 *
 * A trap cannot decide alone whether a focus event is its business. Two modal
 * layers open at once means two document-level traps and one focus event, and a
 * trap that pulled focus back on every event it did not recognise would answer
 * the other trap's move with a move of its own — the two would take turns until
 * the stack overflowed. So only one trap per document may move focus, and every
 * other trap watches and declines.
 */
const traps: TrapRecord[] = [];

/** The trap allowed to move focus for a document: the last one still connected,
 * which is the layer that opened last, so the innermost one wins. */
function innermostTrap(doc: Document): TrapRecord | undefined {
  for (let index = traps.length - 1; index >= 0; index -= 1) {
    const record = traps[index];
    if (record && record.doc === doc && record.root.isConnected) {
      return record;
    }
  }
  return undefined;
}

/**
 * True while the innermost trap is moving focus.
 *
 * `focus()` dispatches `focusin` synchronously, before the call returns, so
 * every trap sees a second event while the first is still being answered.
 * Reacting to it would schedule a move from inside a move, the other half of the
 * bounce. The guard spans the whole turn rather than one layer, because the
 * event that arrives mid-move was caused by us and is not the user's to answer.
 */
let movingFocus = false;

function moveFocusInto(root: HTMLElement): void {
  movingFocus = true;
  try {
    focusFirst(root);
  } finally {
    movingFocus = false;
  }
}

/**
 * Keeps Tab inside a root and pulls back focus that escaped it.
 *
 * The listeners are on the document, capture phase, because focus can leave the
 * root without a keydown inside it (a programmatic focus, or a pointer landing
 * on a page area that is not inert). Tab wraps only at the ends, so the browser
 * keeps its normal behaviour for every other tab stop.
 *
 * Each layer owns its trap, and the traps of a document share one rule: the
 * innermost connected trap is the only one that may move focus or claim Tab.
 * That is what keeps two modal overlays from calling each other's focus handler
 * in a loop; a single modal behaves exactly as before, because it is the only
 * trap and therefore the innermost one.
 */
export function trapFocus(root: HTMLElement): () => void {
  const doc = root.ownerDocument;
  let record: TrapRecord | undefined;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Tab" || event.defaultPrevented || event.isComposing) {
      return;
    }
    if (!record || !root.isConnected || innermostTrap(doc) !== record) {
      // Tab belongs to the innermost layer: an outer trap must not take it.
      return;
    }
    const items = focusables(root);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      if (canReceiveFocus(root)) {
        event.preventDefault();
        root.focus();
      }
      return;
    }
    const active = deepActiveElement(doc);
    if (!(active instanceof Node) || !composedContains(root, active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
    if (event.shiftKey) {
      if (active === first || active === root) {
        event.preventDefault();
        last.focus();
      }
      return;
    }
    if (active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onFocusIn = (event: FocusEvent): void => {
    if (!record) {
      return;
    }
    const target = composedTarget(event);
    // Which of the four reasons applies is the platform foundation's decision:
    // a move already in flight holds, a detached or hidden document declines, a
    // trap that is not the innermost one declines, and focus inside the root is
    // not a pull. This module supplies the facts and performs the pull.
    const verdict = focusPull({
      moving: movingFocus,
      connected: root.isConnected,
      visible: doc.visibilityState !== "hidden",
      innermost: innermostTrap(doc) === record,
      focusInside: target instanceof Node && composedContains(root, target),
    });
    if (verdict === "pull") {
      moveFocusInto(root);
    }
  };

  record = { root, doc, onKeyDown, onFocusIn };
  traps.push(record);
  doc.addEventListener("keydown", onKeyDown, true);
  doc.addEventListener("focusin", onFocusIn, true);
  return () => {
    if (!record) {
      return;
    }
    const index = traps.indexOf(record);
    if (index !== -1) {
      traps.splice(index, 1);
    }
    doc.removeEventListener("keydown", onKeyDown, true);
    doc.removeEventListener("focusin", onFocusIn, true);
    record = undefined;
  };
}

const lastRememberedByDoc = new WeakMap<Document, HTMLElement>();

function restoreElement(element: HTMLElement | undefined): void {
  if (element?.isConnected) {
    element.focus();
  }
}

/**
 * What a popup tells its release about the focus it is handing back.
 *
 * Deliberately not exported: the only caller is the release `rememberFocus`
 * returns, and a type a caller cannot name is a type nobody can grow a second,
 * slightly different copy of.
 */
interface FocusHandBack {
  /** The popup that is closing. Focus inside it is the fact that matters. */
  readonly panel: Element;
  /** Whether the popup ever moved focus into itself. */
  readonly tookFocus: boolean;
  /**
   * Whether focus is inside the popup as it closes. Omitted, it is measured from
   * the document — right for a panel that keeps its content while it closes. A
   * panel that empties itself first has already lost the fact by then and passes
   * what it observed, because the browser losing focus on removal is not the
   * user moving focus.
   */
  readonly focusInside?: boolean;
}

/**
 * Whether an element can take focus right now.
 *
 * The two facts `decideFocusRestore` asks about an opener are "is it still in
 * the document" and "can it take focus", and the second is a DOM read: a
 * disabled trigger, or one a modal above it has made inert, is visible and
 * unable to hold focus. Calling `focus()` there fails silently, which is the
 * failure a reader notices as the keyboard having stopped working.
 */
function canHoldFocus(element: Element): boolean {
  if (!(element instanceof HTMLElement) || !element.isConnected) {
    return false;
  }
  if (isDisabledForFocus(element)) {
    return false;
  }
  return isRendered(element);
}

/**
 * Gives focus back after a popup closes.
 *
 * The decision is the popups foundation's `decideFocusRestore`, over the facts
 * this module is the one place able to read: whether the popup ever held focus,
 * whether focus is still inside it, and whether the remembered opener still
 * exists and can take focus. Two of its rules replace the blind restore: a popup
 * that never took focus gives nothing back, and focus the user has already moved
 * is not taken back — restoring unconditionally could undo a deliberate move to
 * another field in the same click.
 *
 * `"opener"` focuses the trigger, `"body"` blurs what is left so focus falls to
 * the document (the page's own fallback when the opener is gone or unfocusable),
 * and `"none"` leaves focus exactly where it is.
 */
function handBackFocus(opener: Element | undefined, handBack: FocusHandBack): void {
  const doc = handBack.panel.ownerDocument;
  const active = deepActiveElement(doc);
  const focusInside =
    handBack.focusInside ?? (active instanceof Node && composedContains(handBack.panel, active));
  const decision = decideFocusRestore({
    opener:
      opener === undefined
        ? undefined
        : { exists: opener.isConnected, focusable: canHoldFocus(opener) },
    // Focus inside the popup at close time is the same fact as "the popup took
    // it": a host that asked for no initial focus can still have it, because the
    // user tabbed in.
    tookFocus: handBack.tookFocus || focusInside,
    focusInside,
  });
  if (decision.to === "opener" && opener instanceof HTMLElement) {
    opener.focus();
  } else if (decision.to === "body" && active instanceof HTMLElement) {
    active.blur();
  }
}

/**
 * Remembers the element that had focus and returns the release that gives it back.
 *
 * Two shapes of release, because there are two kinds of caller. Called with no
 * argument it is the blind restore it has always been: focus the remembered
 * element if it is still in the document, which is what `restoreFocus` and a
 * menu command want. Called with the closing popup it is the hand-back, and the
 * destination becomes `decideFocusRestore`'s decision — see `handBackFocus`.
 *
 * The blind restore is a no-op when the remembered element left the document:
 * focus must not be forced onto a detached node (browsers silently ignore it,
 * which would make the failure invisible).
 */
export function rememberFocus(doc: Document = document): (handBack?: FocusHandBack) => void {
  const active = deepActiveElement(doc);
  const target =
    active instanceof HTMLElement && active !== doc.body ? active : undefined;
  if (target === undefined) {
    lastRememberedByDoc.delete(doc);
  } else {
    lastRememberedByDoc.set(doc, target);
  }
  let released = false;
  return (handBack?: FocusHandBack) => {
    if (released) {
      return;
    }
    released = true;
    if (handBack === undefined) {
      restoreElement(target);
      return;
    }
    handBackFocus(target, handBack);
  };
}


/**
 * Tracks whether focus is inside one panel, kept from focus events rather than
 * read on demand: a framework may remove the panel before the close asks, and
 * the document cannot answer where focus was then.
 *
 * A node that loses focus with no related target may be the panel's own close
 * removing, hiding or making it inert, or the user leaving it for nothing.
 * Which one is known only once the close has run (a browser can fire the blur
 * of a removal while the node is still connected), so `held` decides then: the
 * close took focus when that node can no longer hold it and focus has gone
 * nowhere since.
 */
export function trackFocusHeld(panel: HTMLElement, initiallyHeld = false): {
  /** Whether focus is inside the panel, as of the last focus event. */
  held(): boolean;
  /** Stops tracking and removes the listeners. */
  release(): void;
} {
  const doc = panel.ownerDocument;
  let held = initiallyHeld;
  let dropped: HTMLElement | undefined;
  const onFocusIn = (): void => {
    held = true;
    dropped = undefined;
  };
  const onFocusOut = (event: FocusEvent): void => {
    const target = event.target;
    const next = event.relatedTarget;
    dropped = next === null && target instanceof HTMLElement ? target : undefined;
    held = next instanceof Node && panel.contains(next);
  };
  panel.addEventListener("focusin", onFocusIn);
  panel.addEventListener("focusout", onFocusOut);
  return {
    held: () => {
      if (held || dropped === undefined || isRendered(dropped)) return held;
      const active = deepActiveElement(doc);
      return active === null || active === doc.body;
    },
    release() {
      panel.removeEventListener("focusin", onFocusIn);
      panel.removeEventListener("focusout", onFocusOut);
    },
  };
}

/** Focuses whatever the last `rememberFocus` recorded for `doc`, if it is still connected. */
export function restoreFocus(doc: Document = document): void {
  restoreElement(lastRememberedByDoc.get(doc));
}

// ---------------------------------------------------------------------------
// Background inertness and page scroll
// ---------------------------------------------------------------------------

interface InertState {
  readonly stack: { except: HTMLElement[] }[];
  release: (() => void) | undefined;
}

const inertStates = new WeakMap<Document, InertState>();

function getInertState(doc: Document): InertState {
  let state = inertStates.get(doc);
  if (state === undefined) {
    state = { stack: [], release: undefined };
    inertStates.set(doc, state);
  }
  return state;
}

function restoreInert(doc: Document): void {
  const state = inertStates.get(doc);
  if (state === undefined) {
    return;
  }
  state.release?.();
  state.release = undefined;
  state.stack.length = 0;
}

/**
 * Makes everything outside the layer root inert, or restores it.
 *
 * Scoped per `Document` and stacked: nested modals push onto the document's
 * modal stack, updating the exempt regions to the topmost modal and restoring
 * the previous modal's exemptions (or the full page when empty) on release.
 */
export function setInertOuter(
  inert: boolean,
  except: HTMLElement[] = [],
  doc: Document = except[0]?.ownerDocument ?? document,
): () => void {
  if (!inert) {
    restoreInert(doc);
    return () => { };
  }
  const state = getInertState(doc);
  const entry = { except: [...except] };
  state.stack.push(entry);
  state.release?.();
  state.release = applyInertRegions(doc, { except: entry.except });
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    const index = state.stack.indexOf(entry);
    if (index !== -1) {
      state.stack.splice(index, 1);
    }
    state.release?.();
    state.release = undefined;
    const top = state.stack[state.stack.length - 1];
    if (top !== undefined) {
      state.release = applyInertRegions(doc, { except: top.except });
    }
  };
}

/**
 * Locks page scroll while preserving the scrollbar's width.
 *
 * The arithmetic is the platform foundation's `scrollLockEdits`, applied by its
 * adapter: the scrollbar's width is compensated on the side the scrollbar is
 * actually on (left in a right-to-left page), added to whatever padding body
 * already had, and never invented when the document cannot report a client width.
 * The gutter is not rounded, so a fractional scrollbar leaves no sub-pixel gap.
 *
 * Counted per document, so nested overlays share one lock and only the last
 * release restores the styles.
 */
export function lockScroll(doc: Document = document): () => void {
  return lockPageScroll(doc);
}

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------

export type AnnouncePriority = "polite" | "assertive";

/** What an announcement looks like to an interceptor (tests, a logger host). */
export type Announcer = (text: string, options: { priority: AnnouncePriority }) => void;

let announcer: Announcer | undefined;

/** Routes announcements to a function instead of the live regions, for tests.
 * `undefined` puts the real regions back. */
export function setAnnouncer(next: Announcer | undefined): void {
  announcer = next;
}

interface AnnouncerState {
  readonly regions: Partial<Record<AnnouncePriority, HTMLElement>>;
  readonly writers: Record<AnnouncePriority, { timer: ReturnType<typeof setTimeout> | undefined }>;
}

const announcerStates = new WeakMap<Document, AnnouncerState>();

function getAnnouncerState(doc: Document): AnnouncerState {
  let state = announcerStates.get(doc);
  if (state === undefined) {
    state = {
      regions: {},
      writers: {
        polite: { timer: undefined },
        assertive: { timer: undefined },
      },
    };
    announcerStates.set(doc, state);
  }
  return state;
}

function ensureRegion(doc: Document, state: AnnouncerState, priority: AnnouncePriority): HTMLElement {
  const existing = state.regions[priority];
  if (existing?.isConnected) {
    return existing;
  }
  const region = existing ?? doc.createElement("div");
  if (!existing) {
    region.setAttribute(ANNOUNCER_ATTRIBUTE, priority);
    region.setAttribute("role", priority === "assertive" ? "alert" : "status");
    region.setAttribute("aria-live", priority);
    region.setAttribute("aria-atomic", "true");
    region.setAttribute("style", ANNOUNCER_HIDDEN);
    state.regions[priority] = region;
  }
  (doc.body ?? doc.documentElement).append(region);
  return region;
}

/**
 * Announces text through a live region.
 *
 * The region is cleared immediately and written one task later. Writing both in
 * the same task leaves the accessible name unchanged from the screen reader's
 * point of view, so the second `"Saved"` is never read; clearing first is what
 * makes repetition audible. A newer announcement replaces the pending one, so a
 * burst of messages is not queued behind a stale one.
 */
export function announce(
  text: string,
  options: { priority?: AnnouncePriority; doc?: Document } = {},
): void {
  const priority = options.priority ?? "polite";
  if (text === "") {
    return;
  }
  if (announcer) {
    announcer(text, { priority });
    return;
  }
  const doc = options.doc ?? document;
  const state = getAnnouncerState(doc);
  const region = ensureRegion(doc, state, priority);
  region.textContent = "";
  const writer = state.writers[priority];
  if (writer.timer !== undefined) {
    clearTimeout(writer.timer);
  }
  writer.timer = setTimeout(() => {
    writer.timer = undefined;
    region.textContent = text;
  }, 0);
}
