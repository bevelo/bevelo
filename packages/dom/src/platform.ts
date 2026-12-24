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
// 1. Dismissal is the stack's. An overlay never asks whether it is the
//    innermost one: Escape goes to the top layer only, and an outside press goes
//    to every layer it is outside of, top down, until one contains it or shields
//    the layers beneath.
// 2. A layer opened from inside another is part of it, wherever it renders: the
//    stack records which layer held its opener, and `registerPortal` records the
//    natural parent of a portalled node, so a press or focus inside a child reads
//    as inside its parent even though the DOM says otherwise.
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
import { listen } from "@bevelo/runtime/events";
import { ENDING_STYLE_ATTRIBUTE, STARTING_STYLE_ATTRIBUTE } from "./layer";
import type { LayerPhase } from "./layer";
import {
  applyInertRegions,
  type InertRegionsOptions,
  MEDIA_QUERIES,
  focusPull,
  lockPageScroll,
} from "./foundation/platform";
import { decideFocusRestore } from "./foundation/popups";
import type { Cleanup } from "./signal";
import {
  composedContains,
  deepActiveElement,
  focusables,
  isDisabledForFocus,
  isRendered,
  nextTabbable,
  parentOrShadowHost,
  positiveTabStops,
  radioGroup,
  tabOrder,
} from "./focus-order";

export { focusablePressTarget, focusables, isTabbable, nextTabbable, tabOrder } from "./focus-order";

const ESCAPE_KEYS = /* @__PURE__ */ new Set(["Escape", "Esc"]);
/** The root the overlays live in, and the kit's live regions. */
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

const createdRoots = /* @__PURE__ */ new WeakMap<Document, HTMLElement>();
const overriddenRoots = /* @__PURE__ */ new WeakMap<Document, HTMLElement>();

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

const portalOwners = /* @__PURE__ */ new WeakMap<Element, Element>();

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
interface PressPolicy {
  readonly outsidePress: "pointerdown" | "click";
  readonly shield: boolean;
  readonly consume: OutsidePressConsumption;
  readonly inside: () => readonly (Element | null | undefined)[];
}

interface LayerRecord {
  readonly id: number;
  readonly element: HTMLElement;
  readonly doc: Document;
  readonly options: LayerOptions;
  readonly handlers: Set<DismissHandler>;
  readonly restores: (() => void)[];
  released: boolean;
  /** Set while `bindDismissals` holds the layer: how outside presses reach it. */
  press: PressPolicy | undefined;
  /** Whether Escape is this layer's right now; unset means always. */
  takesEscape: (() => boolean) | undefined;
  /**
   * The layer this one opened from: the one that held its opener. A press or
   * focus inside a child layer is inside its parent too, wherever the child
   * renders.
   */
  parent: LayerRecord | undefined;
}

/** The last press in each document, for telling which layer a new one opened from. */
const lastPresses = /* @__PURE__ */ new WeakMap<Document, { readonly target: Node | null; readonly at: number }>();

/** Where focus was before its last move in each document. */
const focusOrigins = /* @__PURE__ */ new WeakMap<Document, Node | null>();

/** How long after a press a layer that opens counts as opened by it. */
const PRESS_OPENS_WITHIN = 1000;

const stack: LayerRecord[] = [];
let sequence = 0;

interface DocumentListeners {
  count: number;
  readonly stop: () => void;
}

const documentListeners = /* @__PURE__ */ new WeakMap<Document, DocumentListeners>();

function topRecord(doc: Document): LayerRecord | undefined {
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    const record = stack[index];
    if (record && !record.released && record.doc === doc) {
      return record;
    }
  }
  return undefined;
}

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

/** The logical parent: a portalled node's owner, else its parent or shadow host. */
function logicalParent(element: Element): Element | null {
  return portalOwners.get(element) ?? parentOrShadowHost(element);
}

/** Whether `node` sits inside `root`, following portalled nodes back to their owners. */
function logicallyContains(root: Element, node: Node | null): boolean {
  let current: Element | null = node instanceof Element ? node : (node?.parentElement ?? null);
  while (current) {
    if (current === root) {
      return true;
    }
    current = logicalParent(current);
  }
  return false;
}

/** Whether a node counts as inside a layer: its element, anything portalled
 * from it, and whatever its dismissal binding names as inside (its trigger). */
function insideRecord(record: LayerRecord, node: Node | null, event?: Event): boolean {
  if (logicallyContains(record.element, node)) {
    return true;
  }
  for (const extra of record.press?.inside() ?? []) {
    if (extra && logicallyContains(extra, node)) {
      return true;
    }
  }
  for (const other of stack) {
    if (!other.released && other.parent === record && insideRecord(other, node, event)) {
      return true;
    }
  }
  return event !== undefined && typeof event.composedPath === "function" && event.composedPath().includes(record.element);
}

/** The topmost open layer that holds one of the nodes, other than `self`. */
function layerHolding(doc: Document, nodes: readonly (Node | null | undefined)[], self: LayerRecord): LayerRecord | undefined {
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    const record = stack[index];
    if (!record || record === self || record.released || record.doc !== doc) {
      continue;
    }
    if (nodes.some((node) => node !== null && node !== undefined && insideRecord(record, node))) {
      return record;
    }
  }
  return undefined;
}

/**
 * The layer a new one opened from: the one holding the press that just opened
 * it, else the one holding focus, which is where a keyboard opened it from. A
 * field that took focus as the new layer mounted answers for where focus was.
 */
function openerLayer(record: LayerRecord): LayerRecord | undefined {
  const doc = record.doc;
  const press = lastPresses.get(doc);
  const pressed = press !== undefined && performance.now() - press.at < PRESS_OPENS_WITHIN ? press.target : null;
  const active = deepActiveElement(doc);
  const focused = logicallyContains(record.element, active) ? focusOrigins.get(doc) : active;
  return layerHolding(doc, [pressed], record) ?? layerHolding(doc, [focused], record);
}

/** Whether `node` is inside the layer held by `element`, or any layer opened
 * from it; an element that is not a layer is asked about its subtree. */
function layerTreeContains(element: Element, node: Node | null): boolean {
  const record = stack.find((entry) => !entry.released && entry.element === element);
  return record === undefined ? logicallyContains(element, node) : insideRecord(record, node);
}

/**
 * The layers an outside press dismisses, top down: every layer the press is
 * outside of, until one that contains it or one that shields the layers
 * beneath it. A press inside a child layer is inside its parent too, because
 * the child is portalled from it.
 */
function pressPlan(doc: Document, target: Node | null, event: Event): LayerRecord[] {
  const dismissed: LayerRecord[] = [];
  if (inPersistentLayer(target)) {
    return dismissed;
  }
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    const record = stack[index];
    if (!record || record.released || record.doc !== doc || record.press === undefined) {
      continue;
    }
    if (insideRecord(record, target, event)) {
      break;
    }
    dismissed.push(record);
    if (record.press.shield) {
      break;
    }
  }
  return dismissed;
}

const CONSUMPTION_RANK: Record<OutsidePressConsumption, number> = { none: 0, pointerdown: 1, all: 2 };

/** Delivers an outside press to each planned layer, and answers how much of
 * the press the layers that accepted it consume. */
function dismissPlanned(records: readonly LayerRecord[], event: Event): OutsidePressConsumption {
  let consume: OutsidePressConsumption = "none";
  for (const record of records) {
    const policy = record.press;
    if (
      policy !== undefined &&
      dismissRecord(record, "outside-press", event) &&
      CONSUMPTION_RANK[policy.consume] > CONSUMPTION_RANK[consume]
    ) {
      consume = policy.consume;
    }
  }
  return consume;
}

function swallow(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * The document's listeners, shared by every layer in it and installed while
 * one is open: Escape for whatever no layer's own element heard, and the
 * outside presses.
 *
 * A mouse or pen press dismisses on pointerdown, or, for a layer that asks for
 * "click", once it has also been released outside, so a text selection dragged
 * out of a field never dismisses. Only the primary button arms a "click"
 * dismissal. A touch always waits for its click, so a scroll that starts on the
 * page is not a press.
 */
function listenIn(doc: Document): DocumentListeners {
  let swallowClick = false;
  let touch: { readonly x: number; readonly y: number; readonly target: Node | null } | undefined;
  let pending: { readonly first: LayerRecord; readonly target: Node | null } | undefined;

  const onKeyDown = (event: KeyboardEvent): void => dispatchEscape(doc, event);

  const onPointerDown = (event: PointerEvent): void => {
    lastPresses.set(doc, { target: composedTarget(event), at: performance.now() });
    swallowClick = false;
    pending = undefined;
    touch = undefined;
    if (event.defaultPrevented) {
      return;
    }
    const target = composedTarget(event);
    if (event.pointerType === "touch") {
      touch = { x: event.clientX, y: event.clientY, target };
      return;
    }
    const dismissed = pressPlan(doc, target, event);
    const first = dismissed[0];
    if (first === undefined) {
      return;
    }
    if (first.press?.outsidePress === "click") {
      if (event.button !== 0) {
        return;
      }
      pending = { first, target };
      if (first.press.consume !== "none") {
        // Keeps the press from moving focus while it is undecided.
        event.preventDefault();
        swallowClick = first.press.consume === "all";
      }
      return;
    }
    const consume = dismissPlanned(dismissed, event);
    if (consume !== "none") {
      swallow(event);
      swallowClick = consume === "all";
    }
  };

  const onPointerUp = (event: PointerEvent): void => {
    const press = pending;
    pending = undefined;
    if (press === undefined || press.first.released) {
      return;
    }
    if (insideRecord(press.first, composedTarget(event), event)) {
      return;
    }
    dismissPlanned(pressPlan(doc, press.target, event), event);
  };

  const onClick = (event: MouseEvent): void => {
    // A key's click (detail 0), like Space on a trigger, was never the press's.
    if (swallowClick && event.detail > 0) {
      swallowClick = false;
      swallow(event);
      return;
    }
    swallowClick = false;
    const press = touch;
    touch = undefined;
    if (press === undefined || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) {
      return;
    }
    if (dismissPlanned(pressPlan(doc, press.target, event), event) !== "none") {
      swallow(event);
    }
  };

  const stopKeyDown = listen(doc, "keydown", onKeyDown);
  const stopPointerDown = listen(doc, "pointerdown", onPointerDown, true);
  const stopPointerUp = listen(doc, "pointerup", onPointerUp, true);
  const stopClick = listen(doc, "click", onClick, true);
  const stopFocusIn = listen(doc, "focusin", (event) => {
    focusOrigins.set(doc, event.relatedTarget instanceof Node ? event.relatedTarget : null);
  }, true);
  return {
    count: 0,
    stop() {
      stopKeyDown();
      stopPointerDown();
      stopPointerUp();
      stopFocusIn();
      focusOrigins.delete(doc);
      if (!swallowClick) {
        stopClick();
        return;
      }
      // The press that closed the last layer still owes its click, which would
      // reach the page: it is swallowed when it comes, and forgotten at the next press.
      const off = (): void => {
        stopClick();
        stopOffClick();
        stopOffDown();
      };
      const stopOffClick = listen(doc, "click", off, true);
      const stopOffDown = listen(doc, "pointerdown", off, true);
    },
  };
}

function acquireDocumentListeners(doc: Document): void {
  let entry = documentListeners.get(doc);
  if (entry === undefined) {
    entry = listenIn(doc);
    documentListeners.set(doc, entry);
  }
  entry.count += 1;
}

function releaseDocumentListeners(doc: Document): void {
  const entry = documentListeners.get(doc);
  if (entry === undefined) {
    return;
  }
  entry.count -= 1;
  if (entry.count > 0) {
    return;
  }
  documentListeners.delete(doc);
  entry.stop();
}

/**
 * Escape goes to the top layer of the document. The layer's own element hears
 * it first, in the bubble phase, so a control inside that handled the key
 * (preventDefault) keeps it, and an ancestor of the layer hears it already
 * handled. The document hears what no layer's element saw, like Escape with
 * focus on the body.
 */
function dispatchEscape(doc: Document, event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  if (!ESCAPE_KEYS.has(event.key)) {
    return;
  }
  const top = topRecord(doc);
  if (!top || top.takesEscape?.() === false) {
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
  for (const handler of Array.from(record.handlers)) {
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
  releaseDocumentListeners(record.doc);
}

/**
 * Puts an element on the layer stack, bottom to top.
 *
 * This registers the document's listeners (one set per document, shared by
 * every layer, installed on demand) and the element's own Escape listener and,
 * for a modal layer, makes the rest of the page inert and locks page scroll
 * until the layer is released. The alternative — each overlay installing its
 * own listeners and asking "am I topmost?" — makes every overlay aware of every other.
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
    press: undefined,
    takesEscape: undefined,
    parent: undefined,
  };
  record.parent = openerLayer(record);
  stack.push(record);
  refreshInert(doc);
  acquireDocumentListeners(doc);
  const onKeyDown = (event: KeyboardEvent): void => {
    if (topRecord(doc) === record) {
      dispatchEscape(doc, event);
    }
  };
  record.restores.push(listen(element, "keydown", onKeyDown));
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
  "@layer bevelo{:where([popover][data-bevelo-top-layer]){inset:auto;width:auto;height:auto;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:visible;color:inherit;background:none}}";

function ensurePopoverReset(doc: Document): void {
  if (doc.getElementById(POPOVER_RESET_ID) !== null) {
    return;
  }
  const style = doc.createElement("style");
  style.id = POPOVER_RESET_ID;
  style.textContent = POPOVER_RESET_CSS;
  (doc.head ?? doc.documentElement)?.prepend(style);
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
      // Hiding a popover that is not showing does nothing.
      el.hidePopover();
    } catch {
      // Ignore when already detached.
    }
    element.removeAttribute("data-bevelo-top-layer");
    if (previousPopover === null) {
      element.removeAttribute("popover");
    } else if (previousPopover !== "manual") {
      element.setAttribute("popover", previousPopover);
    }
  };
}

// ---------------------------------------------------------------------------
// Persistent layers
// ---------------------------------------------------------------------------
//
// A persistent layer, like a toast region, stays usable whatever opens after
// it: a modal leaves it out of the inert pass and its focus trap lets focus
// into it, and a press inside it dismisses no layer. Shown in the top layer, it
// goes back above any layer's popover that opens later, because the top layer
// stacks in the order elements were shown.

const persistentLayers = /* @__PURE__ */ new Set<Element>();
const raising = /* @__PURE__ */ new WeakMap<Document, { count: number; readonly off: () => void }>();

/** Whether a node sits inside a persistent layer. */
export function inPersistentLayer(node: Node | null | undefined): boolean {
  if (node === null || node === undefined) {
    return false;
  }
  for (const element of persistentLayers) {
    if (element.isConnected && composedContains(element, node)) {
      return true;
    }
  }
  return false;
}

/** Whether a popover that opened belongs to a layer on the stack. A popover no
 * layer owns, like an extension's that shows itself again to stay on top, is
 * left alone, or the two would raise each other forever. */
function ownedByLayer(opened: Element): boolean {
  return stack.some(
    (record) => !record.released && (composedContains(record.element, opened) || composedContains(opened, record.element)),
  );
}

/** Shows a top-layer element again, which moves it to the top, keeping focus where it was. */
function showAgain(element: HTMLElement): void {
  if (!element.isConnected || !element.matches(":popover-open")) {
    return;
  }
  const doc = element.ownerDocument;
  const focused = doc.activeElement;
  const el = element as HTMLElement & { showPopover(): void; hidePopover(): void };
  try {
    el.hidePopover();
    el.showPopover();
  } catch {
    // Ignore when detached or forbidden by an ancestor environment.
  }
  if (focused instanceof HTMLElement && focused !== doc.activeElement) {
    focused.focus({ preventScroll: true });
  }
}

function raiseAbovePopups(doc: Document): () => void {
  let entry = raising.get(doc);
  if (entry === undefined) {
    const onToggle = (event: Event): void => {
      const opened = event.target;
      if ((event as Event & { newState?: string }).newState !== "open" || !(opened instanceof Element)) {
        return;
      }
      if (inPersistentLayer(opened) || !ownedByLayer(opened)) {
        return;
      }
      for (const element of persistentLayers) {
        if (element instanceof HTMLElement && element.ownerDocument === doc) {
          showAgain(element);
        }
      }
    };
    // Toggle events don't bubble, so the document hears them while capturing.
    entry = { count: 0, off: listen(doc, "toggle", onToggle, true) };
    raising.set(doc, entry);
  }
  const current = entry;
  current.count += 1;
  let done = false;
  return () => {
    if (done) {
      return;
    }
    done = true;
    current.count -= 1;
    if (current.count === 0) {
      current.off();
      raising.delete(doc);
    }
  };
}

type CloseWatcherLike = EventTarget & { destroy(): void };
type CloseWatcherConstructor = new () => CloseWatcherLike;

/**
 * Answers the platform's back gesture for a held layer through a CloseWatcher.
 * The watcher is created when the layer binds and destroyed when the cleanup
 * runs. A cancelable close request (one the user activation allows) is
 * answered and the watcher kept; a close that cannot be canceled has already
 * closed the watcher, so a new one takes its place while the layer stays.
 * Where the browser has no CloseWatcher this binds nothing.
 */
export function bindBackGesture(doc: Document, onBack: (event: Event) => void): () => void {
  const Watcher = (doc.defaultView as (Window & { CloseWatcher?: CloseWatcherConstructor }) | null)?.CloseWatcher;
  if (typeof Watcher !== "function") {
    return () => {};
  }
  let current: CloseWatcherLike | undefined;
  let bound = true;
  // The browser also sends Escape to a close watcher. A layer answers Escape
  // from its own key handling, so a close request made by a held Escape is not
  // a back gesture: it is left to the key, and the watcher is armed again.
  let escapeHeld = false;
  const onKeyDown = (event: KeyboardEvent): void => {
    escapeHeld = ESCAPE_KEYS.has(event.key);
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (ESCAPE_KEYS.has(event.key)) {
      escapeHeld = false;
    }
  };
  const stopKeyDown = listen(doc, "keydown", onKeyDown, true);
  const stopKeyUp = listen(doc, "keyup", onKeyUp, true);
  const arm = (): void => {
    if (!bound) {
      return;
    }
    const watcher = new Watcher();
    current = watcher;
    watcher.addEventListener("cancel", (event) => {
      if (escapeHeld) {
        return;
      }
      event.preventDefault();
      onBack(event);
    });
    watcher.addEventListener("close", (event) => {
      if (current === watcher) {
        current = undefined;
      }
      if (!escapeHeld) {
        onBack(event);
      }
      arm();
    });
  };
  arm();
  return () => {
    bound = false;
    stopKeyDown();
    stopKeyUp();
    const watcher = current;
    current = undefined;
    watcher?.destroy();
  };
}

/** Marks an element as a persistent layer until the returned cleanup runs. */
export function bindPersistentLayer(element: HTMLElement): () => void {
  persistentLayers.add(element);
  const doc = element.ownerDocument;
  const stopRaising = raiseAbovePopups(doc);
  refreshInert(doc);
  let bound = true;
  return () => {
    if (!bound) {
      return;
    }
    bound = false;
    persistentLayers.delete(element);
    stopRaising();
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
function queryMediaMatches(view: Window, queryText: string): boolean | undefined {
  const query = view.matchMedia;
  if (typeof query !== "function") {
    return undefined;
  }
  try {
    return query.call(view, queryText).matches;
  } catch {
    return undefined;
  }
}

export function prefersReducedMotion(doc: Document = document): boolean {
  const view = doc.defaultView;
  return view === null ? false : queryMediaMatches(view, MEDIA_QUERIES.reducedMotion) === true;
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
  if (view === undefined) {
    return false;
  }
  const anyHover = queryMediaMatches(view, MEDIA_QUERIES.anyHover);
  if (anyHover !== undefined) {
    return anyHover;
  }
  const hover = queryMediaMatches(view, MEDIA_QUERIES.hover);
  if (hover !== undefined) {
    return hover;
  }
  const anyFine = queryMediaMatches(view, MEDIA_QUERIES.anyFinePointer);
  if (anyFine === true) {
    return true;
  }
  const anyCoarse = queryMediaMatches(view, MEDIA_QUERIES.anyCoarsePointer);
  if (anyFine === false && anyCoarse === false) {
    return false;
  }
  if (anyFine !== undefined || anyCoarse !== undefined) {
    return anyFine !== false;
  }
  const fine = queryMediaMatches(view, MEDIA_QUERIES.finePointer);
  if (fine === true) {
    return true;
  }
  const coarse = queryMediaMatches(view, MEDIA_QUERIES.coarsePointer);
  if (coarse === true || (fine === false && coarse === false)) {
    return false;
  }
  return fine !== undefined && fine !== false;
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

/** How long until the last running animation that has an end reaches it, in ms; 0 when there is none. */
function timeLeft(animations: readonly Animation[]): number {
  let left = 0;
  for (const animation of animations) {
    const end = Number(animation.effect?.getComputedTiming().endTime);
    if (animation.playState === "running" && Number.isFinite(end)) {
      left = Math.max(left, (end - Number(animation.currentTime)) / Math.abs(animation.playbackRate));
    }
  }
  return left;
}

export interface SettleOptions {
  /**
   * How long to wait, in ms, for an animation that isn't getting nearer its end. A longer
   * declared motion raises it. Defaults to {@link PRESENCE_TIMEOUT}.
   */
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

  const cleanup = (): void => {
    finished = true;
    cancelWait?.();
    cancelWait = undefined;
  };

  const finish = (): void => {
    if (finished) {
      return;
    }
    cleanup();
    done();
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
    // A busy page starts and paints a motion late, so one still moving toward
    // its end when the timeout comes is waited for, not cut.
    let left = Infinity;
    const arm = (wait: number): void => {
      const timer = setTimeout(() => {
        if (doc.visibilityState === "hidden") {
          finish();
          return;
        }
        cancelWait = afterPaint(doc, () => {
          const now = timeLeft(animations);
          if (now > 0 && now < left) {
            left = now;
            arm(now + 50);
          } else {
            finish();
          }
        });
      }, wait);
      cancelWait = () => clearTimeout(timer);
    };
    arm(waitFor(element, timeout));
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(finish);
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
  /**
   * Takes over the exit when the host animates it. Called once the phase is
   * `exiting`; the host calls `done` when its own motion has finished and returns
   * a cancel, or `undefined` when it has no motion to wait for and the default
   * exit applies. The stylesheet's declared motion is then not read.
   */
  settle?: (done: () => void) => (() => void) | undefined;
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

  const done = (): void => {
    cancel = undefined;
    options.phase("idle");
  };

  const enter = (): void => {
    clear();
    options.phase("entering");
    cancel = afterPaint(doc, done);
  };

  const exit = (): void => {
    clear();
    const reduced = options.reducedMotion?.() ?? prefersReducedMotion(doc);
    options.phase("exiting");
    const hooked = options.settle?.(done);
    if (hooked !== undefined) {
      cancel = hooked;
      return;
    }
    const settle = (): void => {
      cancel = whenSettled(element, done, { ...(timeout === undefined ? {} : { timeout }), reducedMotion: reduced });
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
        done();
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

/** How much of an outside press a layer keeps from the page. See {@link DismissalOptions.consume}. */
export type OutsidePressConsumption = "all" | "pointerdown" | "none";

/** How a layer bound with {@link bindDismissals} hears its dismissals. */
export interface DismissalOptions {
  /**
   * When an outside press dismisses: at `"pointerdown"`, or at `"click"`, once
   * a primary-button press that started outside is also released outside, so a
   * text selection dragged out of a field or a press that ends inside keeps the
   * layer open. A dialog over a backdrop wants `"click"`.
   * @defaultValue "pointerdown"
   */
  readonly outsidePress?: "pointerdown" | "click";
  /**
   * Stops an outside press at this layer, so the layers beneath it stay open,
   * like a modal dialog whose backdrop was pressed.
   * @defaultValue true for a layer pushed with `modal: true`, else false
   */
  readonly shield?: boolean;
  /**
   * How much of an outside press this layer accepted is kept from the page.
   * `"all"`: it moves no focus and its click is swallowed, so it only closes
   * the layer, as a modal layer wants. `"pointerdown"`: it moves no focus, but
   * its click still lands. `"none"`: the press both closes the layer and does
   * what the user aimed at, as a non-modal popover wants.
   * @defaultValue "pointerdown"
   */
  readonly consume?: OutsidePressConsumption;
  /**
   * Elements that count as inside the layer besides its element, like its
   * trigger: a press or focus there is neither an outside press nor focus leaving.
   */
  readonly inside?: () => readonly (Element | null | undefined)[];
  /**
   * Whether Escape is this layer's right now, asked while it is the top layer.
   * When not, the key is left to the page. A non-modal dialog answers whether
   * focus is inside it.
   */
  readonly takesEscape?: () => boolean;
  /**
   * Called when focus leaves the layer: it moves to an element outside the
   * layer, its `inside` elements and the layers portalled from it, or Tab moves
   * it out of the page. With `windowBlur`, also when the window loses focus.
   * Omitted, focus leaving closes nothing.
   */
  readonly onFocusOut?: (event: Event) => void;
  /**
   * What the window losing focus means, delivered through `onFocusOut`:
   * `"iframe"` only when focus went into an iframe outside the layer (a click
   * into an embed never reaches the page), `"always"` for any window blur, so
   * switching windows closes it too.
   * @defaultValue "never"
   */
  readonly windowBlur?: "always" | "iframe" | "never";
}

/**
 * Listens for focus leaving a layer, for {@link DismissalOptions.onFocusOut}.
 *
 * Focus moving to an element outside is a focusin elsewhere. Tab out of the
 * page lands on the body, which fires no focusin, so a focusout from the layer
 * with nowhere to go counts too, but only when Tab caused it: a focused control
 * that goes away or turns disabled also blurs to nothing, and that is not the
 * user leaving.
 *
 * A field can take focus while its own layer is still mounting, before that
 * layer is on the stack. The verdict on a focusin therefore waits for the
 * running code to finish: by then the layer has named the one it opened from.
 */
function watchFocusOut(record: LayerRecord, options: DismissalOptions, onFocusOut: (event: Event) => void): () => void {
  const doc = record.doc;
  const view = doc.defaultView;
  let tabbing = false;
  const offs: (() => void)[] = [];
  const leaves = (event: Event): void => {
    if (!record.released) {
      onFocusOut(event);
    }
  };
  offs.push(
    listen(doc, "keydown", (event) => {
      tabbing = event.key === "Tab";
    }, true),
    listen(doc, "pointerdown", () => {
      tabbing = false;
    }, true),
    listen(doc, "focusin", (event) => {
      tabbing = false;
      const target = composedTarget(event);
      if (insideRecord(record, target)) {
        return;
      }
      queueMicrotask(() => {
        if (!insideRecord(record, target)) {
          leaves(event);
        }
      });
    }),
    listen(record.element, "focusout", (event) => {
      if (!tabbing || event.relatedTarget !== null) {
        return;
      }
      setTimeout(() => {
        const now = deepActiveElement(doc);
        if (now === null || now === doc.body || !insideRecord(record, now)) {
          leaves(event);
        }
      });
    }),
  );
  const blur = options.windowBlur ?? "never";
  if (view !== null && blur !== "never") {
    const onBlur = (event: Event): void => {
      if (blur === "always") {
        leaves(event);
        return;
      }
      // Focus moving into an iframe blurs the window first; activeElement
      // points at the iframe only once the blur has run.
      setTimeout(() => {
        const active = doc.activeElement;
        if (active instanceof HTMLIFrameElement && !insideRecord(record, active)) {
          leaves(event);
        }
      });
    };
    offs.push(listen(view, "blur", onBlur));
  }
  return () => {
    for (const off of offs) {
      off();
    }
  };
}

/**
 * Binds Escape and outside-press dismissal to one element.
 *
 * The element is the boundary: a press inside it (or inside a node portalled
 * from it, or an `inside` element) is not an outside press. When the element
 * is already a layer this adds a dismissal handler to it instead of stacking a
 * second entry, so an overlay that used `pushLayer` for modal behaviour keeps
 * one place in the stack.
 *
 * Escape is delivered only when this element is the top layer. An outside press
 * goes to every layer it is outside of, top down, until a layer that contains
 * it or one that shields the layers beneath, so a press outside a popover and
 * the menu open from it closes both.
 */
export function bindDismissals(
  element: HTMLElement,
  onDismiss: (reason: DismissReason, event: Event) => boolean | void,
  options: DismissalOptions = {},
): () => void {
  const existing = stack.find((record) => !record.released && record.element === element);
  const record = existing ?? pushRecord(element, {});
  const handler: DismissHandler = (reason, event) => onDismiss(reason, event);
  record.handlers.add(handler);
  const press: PressPolicy = {
    outsidePress: options.outsidePress ?? "pointerdown",
    shield: options.shield ?? record.options.modal === true,
    consume: options.consume ?? "pointerdown",
    inside: options.inside ?? (() => []),
  };
  record.press = press;
  // A named trigger says exactly which layer this one opened from.
  const fromTrigger = options.inside === undefined ? undefined : layerHolding(record.doc, options.inside(), record);
  if (fromTrigger !== undefined && fromTrigger !== record.parent) {
    record.parent = fromTrigger;
    refreshInert(record.doc);
  }
  const takesEscape = options.takesEscape;
  record.takesEscape = takesEscape;
  const stopFocusOut = options.onFocusOut === undefined ? undefined : watchFocusOut(record, options, options.onFocusOut);

  return () => {
    stopFocusOut?.();
    record.handlers.delete(handler);
    if (record.press === press) {
      record.press = undefined;
    }
    if (record.takesEscape === takesEscape) {
      record.takesEscape = undefined;
    }
    if (!existing) {
      releaseRecord(record);
    }
  };
}

// ---------------------------------------------------------------------------
// Focus
// ---------------------------------------------------------------------------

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

const FRAME_GUARD_STYLE = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;outline:none";

/**
 * Takes Tab back from an iframe inside a root.
 *
 * Tab inside an iframe moves focus in the iframe's document, where a trap on
 * this one cannot hear it, and out of its ends to the page or the browser.
 * While an iframe in `root` has focus, a hidden stop on each side of it
 * catches that Tab and sends focus on to the root's neighbouring stop,
 * wrapping at the ends.
 */
function guardFrames(root: HTMLElement): () => void {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  let frame: HTMLIFrameElement | undefined;
  let guards: HTMLElement[] = [];
  const remove = (): void => {
    for (const guard of guards) {
      guard.remove();
    }
    guards = [];
    frame = undefined;
  };
  const guard = (): HTMLElement => {
    const element = doc.createElement("span");
    element.tabIndex = 0;
    element.setAttribute("aria-hidden", "true");
    element.setAttribute("style", FRAME_GUARD_STYLE);
    return element;
  };
  const watch = (): void => {
    const active = doc.activeElement;
    if (guards.length > 0 || !(active instanceof HTMLIFrameElement) || !root.contains(active)) {
      return;
    }
    frame = active;
    const before = guard();
    const after = guard();
    guards = [before, after];
    active.before(before);
    active.after(after);
  };
  // Focus moving into an iframe blurs the window and moves no focus in this
  // document; some browsers point activeElement at the iframe only after the blur.
  const later = (): void => {
    watch();
    setTimeout(watch);
  };
  const onFocusIn = (event: FocusEvent): void => {
    const side = guards.indexOf(event.target as HTMLElement);
    const from = frame;
    remove();
    if (side < 0 || from === undefined) {
      return;
    }
    const stops = tabOrder(root);
    const index = stops.indexOf(from);
    const next = side === 0 ? stops.at(index - 1) : stops.at((index + 1) % stops.length);
    (next ?? root).focus({ preventScroll: true });
  };
  const stopBlur = view ? listen(view, "blur", later) : undefined;
  const stopOut = listen(doc, "focusout", later);
  const stopIn = listen(doc, "focusin", onFocusIn, true);
  return () => {
    stopBlur?.();
    stopOut();
    stopIn();
    remove();
  };
}

/**
 * Keeps Tab inside a root and pulls back focus that escaped it.
 *
 * The listeners are on the document, capture phase, because focus can leave the
 * root without a keydown inside it (a programmatic focus, or a pointer landing
 * on a page area that is not inert). Tab wraps at the ends of Tab order, not
 * document order: a positive tabindex comes first, a shadow root orders its own
 * stops, and a radio group is one stop. Between the ends the browser moves
 * focus, except across a positive tabindex, which the trap steps onto and off
 * itself because the browser would leave for the page's own positive stops.
 *
 * Focus in a layer portalled from the root (a menu opened inside it) is inside
 * the root: the trap neither pulls it back nor takes that layer's Tab.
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
    const stops = tabOrder(root);
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!first || !last) {
      if (canReceiveFocus(root)) {
        event.preventDefault();
        root.focus();
      }
      return;
    }
    const shift = event.shiftKey;
    const active = deepActiveElement(doc);
    if (!(active instanceof HTMLElement) || !composedContains(root, active)) {
      if (active instanceof Node && (layerTreeContains(root, active) || inPersistentLayer(active))) {
        return;
      }
      event.preventDefault();
      (shift ? last : first).focus();
      return;
    }
    let cachedList: HTMLElement[] | undefined;
    const listOf = (): HTMLElement[] => (cachedList ??= focusables(root));
    if (stops.some((el) => el.tabIndex > 0)) {
      const list = listOf();
      const tree = root.getRootNode();
      const ahead = positiveTabStops(list, root);
      if (ahead.length > 0) {
        const light = list.filter((element) => element.getRootNode() === tree);
        const order = [...ahead, ...light.filter((element) => !ahead.includes(element))];
        const index = order.indexOf(active);
        const next = active === root ? order.at(shift ? -1 : 0) : order.at((index + (shift ? -1 : 1)) % order.length);
        const crossing = ahead.includes(active) || (next !== undefined && ahead.includes(next));
        const entersShadow = !shift && active.shadowRoot !== null && focusables(active).length > 0;
        if (active !== root && (index < 0 || !crossing || entersShadow)) {
          return;
        }
        event.preventDefault();
        next?.focus();
        return;
      }
    }
    if (shift ? active === first || active === root : active === last) {
      event.preventDefault();
      (shift ? last : first).focus();
      return;
    }
    // Some engines skip a radio group whose checked radio is behind the
    // modal, so the trap steps into such a group itself.
    const list = listOf();
    const index = list.indexOf(active);
    const next = index < 0 ? undefined : list[index + (shift ? -1 : 1)];
    const group = next instanceof HTMLInputElement && !next.checked ? radioGroup(next) : [];
    if (group.some((radio) => radio.checked) && !group.includes(active as HTMLInputElement)) {
      event.preventDefault();
      next?.focus();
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
      focusInside: target instanceof Node && (layerTreeContains(root, target) || inPersistentLayer(target)),
    });
    if (verdict === "pull") {
      moveFocusInto(root);
    }
  };

  record = { root, doc, onKeyDown, onFocusIn };
  traps.push(record);
  const stopKeyDown = listen(doc, "keydown", onKeyDown, true);
  const stopFocusIn = listen(doc, "focusin", onFocusIn, true);
  const stopGuards = guardFrames(root);
  return () => {
    if (!record) {
      return;
    }
    const index = traps.indexOf(record);
    if (index !== -1) {
      traps.splice(index, 1);
    }
    stopKeyDown();
    stopFocusIn();
    stopGuards();
    record = undefined;
  };
}

/**
 * Moves Tab between a trigger and a panel portalled away from it, so the panel
 * sits in the page's Tab order right after its trigger, wherever it renders.
 *
 * While bound: Tab from the trigger enters the panel's first stop, Shift+Tab
 * from the panel's first stop (or the panel itself) goes back to the trigger,
 * and Tab from its last stop goes to the first tabbable element after the
 * trigger in document order. With nothing after the trigger, Tab is left to the
 * browser, which moves focus out of the page. Call it while the panel is open
 * and non-modal; the returned cleanup removes the listeners.
 *
 * A panel with nothing to tab to takes focus itself, unless `skipEmpty` is set:
 * then Tab from the trigger is left to the browser. Each Tab reads the panel
 * again, so content that arrives while it is open counts.
 */
export function bindFocusFlow(
  panel: HTMLElement,
  trigger: () => HTMLElement | null | undefined,
  options: { readonly skipEmpty?: boolean } = {},
): () => void {
  const doc = panel.ownerDocument;
  const onTriggerKeyDown = (event: KeyboardEvent): void => {
    const from = trigger();
    if (event.key !== "Tab" || event.shiftKey || event.defaultPrevented || from === null || from === undefined) {
      return;
    }
    const target = composedTarget(event);
    if (!(target instanceof Node) || !composedContains(from, target)) {
      return;
    }
    const first = tabOrder(panel)[0];
    if (first === undefined && options.skipEmpty === true) {
      return;
    }
    event.preventDefault();
    (first ?? panel).focus();
  };
  const onPanelKeyDown = (event: KeyboardEvent): void => {
    const from = trigger();
    if (event.key !== "Tab" || event.defaultPrevented || event.isComposing || from === null || from === undefined || !from.isConnected) {
      return;
    }
    const stops = tabOrder(panel);
    const active = deepActiveElement(doc);
    if (event.shiftKey) {
      if (stops.length === 0 || active === stops[0] || active === panel) {
        event.preventDefault();
        from.focus();
      }
      return;
    }
    if (stops.length === 0 || active === stops[stops.length - 1]) {
      const next = nextTabbable(from, panel);
      if (next !== undefined) {
        event.preventDefault();
        next.focus();
      }
    }
  };
  const stopTriggerKey = listen(doc, "keydown", onTriggerKeyDown, true);
  const stopPanelKey = listen(panel, "keydown", onPanelKeyDown);
  return () => {
    stopTriggerKey();
    stopPanelKey();
  };
}

const lastRememberedByDoc = /* @__PURE__ */ new WeakMap<Document, HTMLElement>();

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
  /**
   * Where focus goes when the opener is gone or cannot take it, before the
   * opener's place in the page is tried.
   */
  readonly fallback?: () => HTMLElement | null | undefined;
  /** An explicit close target, tried before the trigger chain when it can hold focus. */
  readonly target?: HTMLElement | null | undefined;
  /** Leaves focus exactly where it is. */
  readonly leaveFocus?: boolean;
}

/** One step of the path from an opener up to the body, with the element
 * siblings that mark its place once it is gone. */
interface PlaceStep {
  readonly node: Element;
  readonly next: Element | null;
  readonly previous: Element | null;
}

function readPlace(element: Element): PlaceStep[] {
  const body = element.ownerDocument.body;
  const path: PlaceStep[] = [];
  for (let node: Element | null = element; node !== null && node !== body; node = node.parentElement) {
    path.push({ node, next: node.nextElementSibling, previous: node.previousElementSibling });
  }
  return path;
}

/**
 * The element that took the opener's place in Tab order: the first tabbable
 * after where it was, in document order (a positive tabindex later in the page
 * is not "after" it), else the last one before. An opener still in the page
 * that cannot take focus hands focus to what follows it, as one that left does.
 */
function neighbourOf(opener: Element, place: readonly PlaceStep[], panel: Element): HTMLElement | undefined {
  const doc = opener.ownerDocument;
  const body = doc.body;
  if (body === null) {
    return undefined;
  }
  const candidates = focusables(body).filter((element) => !logicallyContains(panel, element));
  const position = (node: Node, candidate: Node): number => node.compareDocumentPosition(candidate);
  const after = (node: Node) => (candidate: Node): boolean =>
    node.contains(candidate) || (position(node, candidate) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  const before = (node: Node) => (candidate: Node): boolean =>
    !node.contains(candidate) && (position(node, candidate) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
  if (opener.isConnected) {
    return (
      candidates.find((candidate) => after(opener)(candidate) && !opener.contains(candidate)) ??
      candidates.filter(before(opener)).pop()
    );
  }
  const index = place.findIndex((step, at) => !step.node.isConnected && (place[at + 1]?.node ?? body).isConnected);
  const step = place[index];
  if (step === undefined) {
    return undefined;
  }
  const parent = place[index + 1]?.node ?? body;
  const inPlace = (sibling: Element | null): sibling is Element => sibling !== null && sibling.parentNode === parent;
  if (inPlace(step.next)) {
    return candidates.find(after(step.next)) ?? candidates.filter(before(step.next)).pop();
  }
  if (inPlace(step.previous)) {
    const previous = step.previous;
    return (
      candidates.find((candidate) => !previous.contains(candidate) && after(previous)(candidate)) ??
      candidates.filter((candidate) => previous.contains(candidate) || before(previous)(candidate)).pop()
    );
  }
  return candidates.find(after(parent)) ?? candidates.filter(before(parent)).pop();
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
 * `"opener"` focuses the trigger. `"body"`, the answer when the opener is gone
 * or cannot take focus, focuses the caller's fallback, else the element that
 * took the opener's place in Tab order, else blurs what is left so focus falls
 * to the document. `"none"` leaves focus exactly where it is.
 */
function handBackFocus(opener: Element | undefined, place: readonly PlaceStep[], handBack: FocusHandBack): void {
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
  if (handBack.leaveFocus === true || decision.to === "none") {
    return;
  }
  const requested = handBack.target;
  if (requested !== null && requested !== undefined && canHoldFocus(requested) && !composedContains(handBack.panel, requested)) {
    requested.focus();
    if (deepActiveElement(doc) === requested) {
      return;
    }
  }
  if (decision.to === "opener" && opener instanceof HTMLElement) {
    opener.focus();
    return;
  }
  if (decision.to !== "body") {
    return;
  }
  const explicit = handBack.fallback?.();
  const target =
    explicit !== null && explicit !== undefined && canHoldFocus(explicit)
      ? explicit
      : opener === undefined
        ? undefined
        : neighbourOf(opener, place, handBack.panel);
  if (target !== undefined) {
    target.focus();
  } else if (active instanceof HTMLElement) {
    active.blur();
  }
}

/**
 * Remembers the opener, or the element that had focus when none is named, and
 * returns the release that gives focus back.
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
export function rememberFocus(
  doc: Document = document,
  opener?: HTMLElement,
): (handBack?: FocusHandBack) => void {
  const active = deepActiveElement(doc);
  const target =
    opener ?? (active instanceof HTMLElement && active !== doc.body ? active : undefined);
  if (target === undefined) {
    lastRememberedByDoc.delete(doc);
  } else {
    lastRememberedByDoc.set(doc, target);
  }
  // Read now, while the opener is in the page: a closing popup whose trigger
  // went away needs to know where it was.
  const place = target === undefined ? [] : readPlace(target);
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
    handBackFocus(target, place, handBack);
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
  let dropped: { readonly element: HTMLElement; readonly rendered: boolean; readonly moved: boolean } | undefined;
  const onFocusIn = (): void => {
    held = true;
    dropped = undefined;
  };
  const onFocusOut = (event: FocusEvent): void => {
    const target = event.target;
    const next = event.relatedTarget;
    dropped = target instanceof HTMLElement
      ? { element: target, rendered: isRendered(target), moved: next instanceof Node }
      : undefined;
    held = next instanceof Node && panel.contains(next);
  };
  const stopIn = listen(panel, "focusin", onFocusIn);
  const stopOut = listen(panel, "focusout", onFocusOut);
  return {
    held: () => {
      if (held || dropped === undefined) return held;
      // Inerting or hiding the panel can make the browser choose a fallback in
      // the same blur. That move is the close's effect, not the user leaving.
      if (dropped.moved) return !dropped.rendered;
      if (isRendered(dropped.element)) return held;
      const active = deepActiveElement(doc);
      return active === null || active === doc.body;
    },
    release() {
      stopIn();
      stopOut();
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

/** A layer opened from a kept element, or a node portalled from inside one,
 * belongs to it, like a menu a modal popover opened: it stays usable. */
function inertOptions(except: readonly HTMLElement[]): InertRegionsOptions {
  return {
    except,
    keeps: (element) => inPersistentLayer(element) || except.some((kept) => layerTreeContains(kept, element)),
  };
}

/** Applies the document's inert pass again, for a layer that just opened from
 * a kept one and may have been made inert while it was closed. */
function refreshInert(doc: Document): void {
  const state = inertStates.get(doc);
  const top = state?.stack[state.stack.length - 1];
  if (state === undefined || top === undefined) {
    return;
  }
  state.release?.();
  state.release = applyInertRegions(doc, inertOptions(top.except));
}

/**
 * Makes everything outside the given elements inert, or restores it. Live
 * regions stay usable, and so does anything portalled from a kept element.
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
  state.release = applyInertRegions(doc, inertOptions(entry.except));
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
      state.release = applyInertRegions(doc, inertOptions(top.except));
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

/** Creates both live regions ahead of the first announcement, so a screen
 * reader already follows them when it comes. */
export function prepareAnnouncements(doc: Document = document): void {
  if (announcer || doc.body === null) {
    return;
  }
  const state = getAnnouncerState(doc);
  ensureRegion(doc, state, "polite");
  ensureRegion(doc, state, "assertive");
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
