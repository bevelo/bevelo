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
// Only one document is supported. An iframe host would need a document
// parameter on the layer and inert helpers; overlays do not run there today.

const ESCAPE_KEYS = new Set(["Escape", "Esc"]);
const PORTAL_ROOT_ATTRIBUTE = "data-ui-kit-layer-root";
const ANNOUNCER_ATTRIBUTE = "data-ui-kit-announcer";
/** Hidden from sight, not from assistive technology: the opposite of what a
 * screen reader needs, which is why it is clip, never display:none. */
const ANNOUNCER_HIDDEN =
  "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0";

/** Why a layer was asked to dismiss. */
export type DismissReason = "escape-key" | "outside-press";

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
 * `<div data-ui-kit-layer-root>` per document, as the last child of body.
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

// ---------------------------------------------------------------------------
// Layer stack
// ---------------------------------------------------------------------------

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
    record.restores.push(setInertOuter(true, [element]));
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

/** The stacked elements, bottom to top. */
export function layers(): readonly HTMLElement[] {
  return stack.map((record) => record.element);
}

/** Whether this element is the top layer of its document. */
export function isTopLayer(element: HTMLElement): boolean {
  return topRecord(element.ownerDocument)?.element === element;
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
    node = node.parentElement;
  }
  // The conventional `offsetParent !== null` test is deliberately absent: jsdom
  // never implements offsetParent, and a position:fixed element has a null
  // offsetParent in a real browser, so that test would hide exactly the content
  // overlays are made of. Computed style is what a stylesheet actually says.
  return true;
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
  for (const candidate of root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)) {
    if (candidate.tabIndex < 0) {
      continue;
    }
    if (isDisabledForFocus(candidate)) {
      continue;
    }
    if (!isRendered(candidate)) {
      continue;
    }
    found.push(candidate);
  }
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
    const active = doc.activeElement;
    if (!(active instanceof Node) || !root.contains(active)) {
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
    if (movingFocus || !record || !root.isConnected) {
      return;
    }
    const target = event.target;
    if (target instanceof Node && root.contains(target)) {
      return;
    }
    // Focus left this root, but a more innermost trap owns the move: it either
    // already holds focus or is pulling it back on this same turn.
    if (innermostTrap(doc) !== record) {
      return;
    }
    moveFocusInto(root);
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

let lastRemembered: HTMLElement | undefined;

function restoreElement(element: HTMLElement | undefined): void {
  if (element?.isConnected) {
    element.focus();
  }
}

/**
 * Remembers the element that had focus and returns a release that gives it back.
 *
 * The restore is a no-op when the remembered element left the document: focus
 * must not be forced onto a detached node (browsers silently ignore it, which
 * would make the failure invisible). This is also what `restoreFocus` uses, so a
 * dialog can remember in its setup and restore from a menu command.
 */
export function rememberFocus(): () => void {
  const active = document.activeElement;
  lastRemembered =
    active instanceof HTMLElement && active !== document.body ? active : undefined;
  const target = lastRemembered;
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    restoreElement(target);
  };
}

/** Focuses whatever the last `rememberFocus` recorded, if it is still connected. */
export function restoreFocus(): void {
  restoreElement(lastRemembered);
}

// ---------------------------------------------------------------------------
// Background inertness and page scroll
// ---------------------------------------------------------------------------

let inertDepth = 0;
const inerted: HTMLElement[] = [];

function applyInert(except: readonly HTMLElement[]): void {
  const doc = document;
  const root = layerRoot(doc);
  for (const child of [...doc.body.children]) {
    if (!(child instanceof HTMLElement)) {
      continue;
    }
    if (child === root || child.hasAttribute(ANNOUNCER_ATTRIBUTE)) {
      // The layer root holds the overlays themselves, and a live region silenced
      // by inert would make every announcement meaningless.
      continue;
    }
    if (except.some((element) => element === child || child.contains(element))) {
      // A container holding an exception cannot be inert without inerting the
      // exception too; portalled overlays avoid the tradeoff entirely.
      continue;
    }
    if (child.hasAttribute("inert")) {
      // Someone else owns it; restoring must not remove their attribute.
      continue;
    }
    child.setAttribute("inert", "");
    inerted.push(child);
  }
}

function restoreInert(): void {
  for (const element of inerted) {
    element.removeAttribute("inert");
  }
  inerted.length = 0;
  inertDepth = 0;
}

/**
 * Makes everything outside the layer root inert, or restores it.
 *
 * Counted: nested modals push the count, and the background only becomes
 * interactive again when the last one releases. `false` forces the page back,
 * which is what a host does when it tears everything down at once.
 *
 * Only what this call actually changed is restored. An element that already had
 * `inert` is left alone, because a second inert is not ours to remove.
 */
export function setInertOuter(inert: boolean, except: HTMLElement[] = []): () => void {
  if (!inert) {
    restoreInert();
    return () => {};
  }
  inertDepth += 1;
  if (inertDepth === 1) {
    applyInert(except);
  }
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    inertDepth -= 1;
    if (inertDepth <= 0) {
      restoreInert();
    }
  };
}

interface ScrollState {
  count: number;
  htmlOverflow: string;
  bodyPadding: string;
  padded: boolean;
}

const scrollLocks = new WeakMap<Document, ScrollState>();

/**
 * Locks page scroll while preserving the scrollbar's width.
 *
 * `overflow: hidden` removes the scrollbar and the page jumps sideways; the
 * gap is added back as padding on body. Counted per document, so nested overlays
 * share one lock and only the last release restores the styles.
 */
export function lockScroll(doc: Document = document): () => void {
  const view = doc.defaultView;
  const html = doc.documentElement;
  const body = doc.body;
  let state = scrollLocks.get(doc);
  if (!state) {
    const current: ScrollState = {
      count: 0,
      htmlOverflow: html.style.overflow,
      bodyPadding: body?.style.paddingRight ?? "",
      padded: false,
    };
    const gap = view ? Math.max(0, Math.round(view.innerWidth - html.clientWidth)) : 0;
    if (gap > 0 && body) {
      const computed = view ? Number.parseFloat(view.getComputedStyle(body).paddingRight) : 0;
      const base = Number.isFinite(computed) ? computed : 0;
      body.style.paddingRight = String(base + gap) + "px";
      current.padded = true;
    }
    html.style.overflow = "hidden";
    state = current;
    scrollLocks.set(doc, current);
  }
  state.count += 1;
  const record = state;
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    record.count -= 1;
    if (record.count > 0) {
      return;
    }
    html.style.overflow = record.htmlOverflow;
    if (body && record.padded) {
      body.style.paddingRight = record.bodyPadding;
    }
    scrollLocks.delete(doc);
  };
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

const regions: Partial<Record<AnnouncePriority, HTMLElement>> = {};
const writers: Record<AnnouncePriority, { timer: ReturnType<typeof setTimeout> | undefined }> = {
  polite: { timer: undefined },
  assertive: { timer: undefined },
};

function ensureRegion(priority: AnnouncePriority): HTMLElement {
  const existing = regions[priority];
  if (existing?.isConnected) {
    return existing;
  }
  const doc = document;
  const region = existing ?? doc.createElement("div");
  if (!existing) {
    region.setAttribute(ANNOUNCER_ATTRIBUTE, priority);
    region.setAttribute("role", priority === "assertive" ? "alert" : "status");
    region.setAttribute("aria-live", priority);
    region.setAttribute("aria-atomic", "true");
    region.setAttribute("style", ANNOUNCER_HIDDEN);
    regions[priority] = region;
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
  options: { priority?: AnnouncePriority } = {},
): void {
  const priority = options.priority ?? "polite";
  if (text === "") {
    return;
  }
  if (announcer) {
    announcer(text, { priority });
    return;
  }
  const region = ensureRegion(priority);
  region.textContent = "";
  const writer = writers[priority];
  if (writer.timer !== undefined) {
    clearTimeout(writer.timer);
  }
  writer.timer = setTimeout(() => {
    writer.timer = undefined;
    region.textContent = text;
  }, 0);
}
