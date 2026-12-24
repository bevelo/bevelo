// Where a resizable group's presses, hovers and cursor live: the facts only the
// document has.
//
// One listener per document serves every group on the page, so a handle's hit
// area can be wider than the line it draws, and two handles of nested groups
// that meet are dragged together, one along each axis. The group's own maths
// never sees an element: a press turns into a distance in percent of the space
// the panels share, and that is all that crosses back.
//
// @stable — follows semver.

import { listen } from "@bevelo/runtime/events";

export type ResizableDomDirection = "horizontal" | "vertical";

/** A handle as the page sees it. */
export interface ResizableHandleTarget {
  /** The handle's element. */
  readonly el: HTMLElement;
  /** The group's element. A press only counts when it landed inside it. */
  readonly root: () => HTMLElement | undefined;
  /** The axis it moves along, or undefined while it cannot move. */
  readonly axis: () => "x" | "y" | undefined;
  /** Its cursor now, which points the only way it can go at a limit. */
  readonly cursor: () => string;
  /** Starts the gesture. `release` ends the page's own drag styling. */
  readonly start: (event: PointerEvent, release: () => void) => void;
  readonly hover: (hovered: boolean) => void;
}

/** A point of a drag, in client coordinates. */
export interface ResizableDragSample {
  readonly x: number;
  readonly y: number;
  readonly event: PointerEvent;
}

/**
 * How wide a hit area is at least, in CSS pixels, centred on the handle. A thin
 * line stays easy to grab, and a touch gets the smallest target size the
 * accessibility guidelines ask for.
 */
const HIT_SIZE = { fine: 11, coarse: 31 };

/** Sizes nearer than this are the same, so a limit reads as reached. */
const EPSILON = 1e-6;

const targets = /* @__PURE__ */ new Set<ResizableHandleTarget>();
/** Looks again, next frame, at what the resting pointer is on. */
const recheck = /* @__PURE__ */ new WeakMap<Document, () => void>();
let hovered: ResizableHandleTarget[] = [];
let active: ResizableHandleTarget[] = [];
let activeTouch = false;
let releaseTouch = (): void => {};

/** The pixels a group's panels share: what the panels measure, whatever the handles take. */
export function resizableSpace(root: Element, direction: ResizableDomDirection): number {
  const side = direction === "horizontal" ? "width" : "height";
  let total = 0;
  for (const panel of root.querySelectorAll('[data-part="panel"]')) {
    if (panel.closest('[data-part="resizable"]') !== root) continue;
    total += panel.getBoundingClientRect()[side];
  }
  return total;
}

/** Makes a handle findable by the presses and hovers near it. Returns the cleanup. */
export function registerResizableHandle(target: ResizableHandleTarget): () => void {
  targets.add(target);
  bindDocument(target.el.ownerDocument);
  return () => {
    targets.delete(target);
    if (hovered.includes(target)) {
      setHovered(hovered.filter((other) => other !== target));
    }
    releaseResizableHandle(target);
  };
}

/** Ends a handle's drag in the page's eyes: its cursor and the drag styles go. */
export function releaseResizableHandle(target: ResizableHandleTarget): void {
  active = active.filter((other) => other !== target);
  // A handle taken off the page never hears its touchend, so the drag's end,
  // not the finger's, lets the page pan again.
  if (active.length === 0) {
    releaseTouch();
    // The pointer may have left the handle behind, at a limit or a collapse.
    recheck.get(target.el.ownerDocument)?.();
  }
  updateCursor(target.el.ownerDocument);
}

/**
 * The cursor may have changed, as it does when a handle reaches a limit, or
 * moves or locks under a pointer that rests.
 */
export function refreshResizableCursor(doc: Document): void {
  if (hovered.length > 0 && active.length === 0) recheck.get(doc)?.();
  updateCursor(doc);
}

/** The cursor for a handle: its axis, or at a limit the one way it can still go. */
export function resizableCursor(
  value: { readonly now: number; readonly min: number; readonly max: number } | undefined,
  direction: ResizableDomDirection,
  rtl: boolean,
): string {
  const vertical = direction === "vertical";
  const both = vertical ? "ns-resize" : "ew-resize";
  if (value === undefined) return both;
  const atMin = value.now <= value.min + EPSILON;
  const atMax = value.now >= value.max - EPSILON;
  if (atMin === atMax) return both;
  if (vertical) return atMin ? "s-resize" : "n-resize";
  return atMin !== rtl ? "e-resize" : "w-resize";
}

/**
 * Tracks one drag from the press that started it: every move is reported as a
 * point, and the end says whether Escape cancelled it. The returned ender is
 * idempotent, for a handle that leaves the page mid-drag.
 */
export function trackResizableDrag(
  el: HTMLElement,
  event: PointerEvent,
  handlers: {
    readonly onMove: (sample: ResizableDragSample) => void;
    readonly onEnd: (event: PointerEvent | undefined, canceled: boolean) => void;
  },
): () => void {
  const doc = el.ownerDocument;
  const pointerId = event.pointerId;
  let ended = false;
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Synthetic input has no live pointer to capture; the document listeners
    // below still see the whole gesture.
  }
  const stop = (): void => {
    stopMove();
    stopUp();
    stopCancel();
    stopKey();
    try {
      el.releasePointerCapture(pointerId);
    } catch {
      // Nothing captured this pointer; released is already the desired state.
    }
  };
  const finish = (next: PointerEvent | undefined, canceled: boolean): void => {
    if (ended) return;
    ended = true;
    stop();
    handlers.onEnd(next, canceled);
  };
  const move = (next: Event): void => {
    const pointer = next as PointerEvent;
    if (pointer.pointerId !== pointerId) return;
    // The release happened where the page could not hear it, like over another
    // process's view, so this move belongs to no drag.
    if (pointer.pointerType === "mouse" && pointer.buttons === 0) {
      finish(pointer, false);
      return;
    }
    handlers.onMove({ x: pointer.clientX, y: pointer.clientY, event: pointer });
  };
  const up = (next: Event): void => {
    const pointer = next as PointerEvent;
    if (pointer.pointerId !== pointerId) return;
    finish(pointer, false);
  };
  const cancel = (next: Event): void => {
    const pointer = next as PointerEvent;
    if (pointer.pointerId !== pointerId) return;
    finish(pointer, false);
  };
  const key = (next: Event): void => {
    if ((next as KeyboardEvent).key !== "Escape") return;
    next.preventDefault();
    next.stopPropagation();
    finish(undefined, true);
  };
  const stopMove = listen(doc, "pointermove", move);
  const stopUp = listen(doc, "pointerup", up);
  const stopCancel = listen(doc, "pointercancel", cancel);
  const stopKey = listen(doc, "keydown", key, true);
  return () => {
    finish(undefined, false);
  };
}

/** Whether a press landed inside one of a handle's two elements. */
function owns(target: ResizableHandleTarget, top: Element): boolean {
  return target.el.contains(top) || target.root()?.contains(top) === true;
}

function someOwns(top: Element): boolean {
  for (const target of targets) {
    if (owns(target, top)) return true;
  }
  return false;
}

/**
 * Whether something is drawn over a handle beside the point, like a full-screen
 * layer inside a panel. The handle under it is out of reach.
 */
function covered(el: HTMLElement, rect: DOMRect, axis: "x" | "y", x: number, y: number): boolean {
  const doc = el.ownerDocument;
  if (typeof doc.elementFromPoint !== "function") return false;
  // Across the whole thickness: a thin line rarely sits on whole pixels, and at
  // its edge the page may answer with the panel beside it.
  return [0, 0.5, 1].every((part) => {
    const top =
      axis === "x"
        ? doc.elementFromPoint(rect.left + rect.width * part, clampTo(y, rect.top, rect.bottom))
        : doc.elementFromPoint(clampTo(x, rect.left, rect.right), rect.top + rect.height * part);
    return top !== null && !el.contains(top) && !top.contains(el);
  });
}

/** A coordinate inside an edge pair; the far edge itself is already outside. */
function clampTo(value: number, start: number, end: number): number {
  return Math.max(start, Math.min(value, end - 0.5));
}

/** The handles at a point: the nearest, plus one of the other axis where two meet. */
function hitTest(
  x: number,
  y: number,
  coarse: boolean,
  top: Element | null,
): ResizableHandleTarget[] {
  // Checked before anything is measured, so a press outside every group reads
  // no layout at all.
  if (top !== null && !someOwns(top)) return [];
  const pad = coarse ? HIT_SIZE.coarse : HIT_SIZE.fine;
  const hits: { target: ResizableHandleTarget; axis: "x" | "y"; distance: number }[] = [];
  for (const target of targets) {
    const axis = target.axis();
    if (axis === undefined || !target.el.isConnected) continue;
    const rect = target.el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    const thickness = axis === "x" ? rect.width : rect.height;
    const reach = Math.max(0, (pad - thickness) / 2);
    const dx = Math.max(rect.left - x, 0, x - rect.right);
    const dy = Math.max(rect.top - y, 0, y - rect.bottom);
    // A handle's own element counts in full, so a line widened by a
    // pseudo-element drags everywhere it shows its cursor.
    const own = top !== null && target.el.contains(top);
    if (own || (dx <= reach && dy <= reach && !covered(target.el, rect, axis, x, y))) {
      hits.push({ target, axis, distance: Math.hypot(dx, dy) });
    }
  }
  if (top !== null && !hits.some((hit) => owns(hit.target, top))) return [];
  hits.sort((a, b) => a.distance - b.distance);
  const nearest = hits[0];
  if (nearest === undefined) return [];
  const crossing = hits.find((hit) => hit.axis !== nearest.axis);
  return crossing === undefined ? [nearest.target] : [nearest.target, crossing.target];
}

function bindDocument(doc: Document): void {
  if (recheck.has(doc)) return;
  const view = doc.defaultView ?? window;
  let frame = 0;
  let point: { x: number; y: number; coarse: boolean } | undefined;
  const look = (): void => {
    frame ||= view.requestAnimationFrame(() => {
      frame = 0;
      if (active.length > 0) return;
      const top =
        point !== undefined && typeof doc.elementFromPoint === "function"
          ? doc.elementFromPoint(point.x, point.y)
          : null;
      setHovered(point === undefined ? [] : hitTest(point.x, point.y, point.coarse, top));
      updateCursor(doc);
    });
  };
  recheck.set(doc, look);

  const press = (event: PointerEvent, capturing: boolean): void => {
    if (event.button !== 0 || !event.isPrimary || event.defaultPrevented || targets.size === 0) {
      return;
    }
    const top = event.target instanceof Element ? event.target : null;
    const hits = hitTest(event.clientX, event.clientY, event.pointerType !== "mouse", top);
    if (hits.length === 0) return;
    const beside = top !== null && !hits.some((hit) => hit.el.contains(top));
    if (beside !== capturing) return;
    if (beside) event.stopImmediatePropagation();
    // No text selection and no focus change: focus stays where the user left it.
    event.preventDefault();
    // A press beside a handle, over a panel's content, drags. Its release would
    // otherwise click whatever sits under it.
    if (beside) swallowNextClick(doc);
    active = hits;
    activeTouch = event.pointerType === "touch";
    if (activeTouch) holdTouch(doc);
    for (const hit of hits) {
      hit.start(event, () => releaseResizableHandle(hit));
    }
    updateCursor(doc);
  };
  // A press beside a handle, where the page shows the resize cursor, is the
  // handle's before the content under it hears it. A press on the handle itself
  // comes after the page's own handlers, so one that prevents it keeps it.
  doc.documentElement.addEventListener("pointerdown", (event) => press(event, true), true);
  doc.addEventListener("pointerdown", (event) => press(event, false));

  // A hover near a handle highlights it and shows its cursor, once a frame.
  doc.addEventListener(
    "pointermove",
    (event) => {
      if (targets.size === 0) return;
      // A finger that lifts rests nowhere.
      point =
        event.pointerType === "touch"
          ? undefined
          : { x: event.clientX, y: event.clientY, coarse: event.pointerType !== "mouse" };
      if (event.buttons === 0 && active.length === 0) look();
    },
    { passive: true },
  );
  doc.documentElement.addEventListener("pointerleave", () => {
    point = undefined;
    setHovered([]);
    updateCursor(doc);
  });
}

/** Swallows the click a press beside a handle would otherwise send on release. */
function swallowNextClick(doc: Document): void {
  const stopSwallow = listen(
    doc,
    "click",
    (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      stopSwallow();
    },
    true,
  );
  // No click follows a press the page handled some other way, so the listener
  // lets the next real click through rather than waiting for one.
  (doc.defaultView ?? window).setTimeout(stopSwallow, 0);
}

/**
 * A press in the touch hit area but beside the handle lands where the page can
 * pan, and the browser would cancel the drag to scroll it.
 */
function holdTouch(doc: Document): void {
  releaseTouch();
  const hold = (event: Event): void => {
    event.preventDefault();
  };
  const end = (event: Event): void => {
    if ((event as TouchEvent).touches.length === 0) releaseTouch();
  };
  // Capturing, so a page handler that stops the event cannot keep it held.
  const stopMove = listen(doc, "touchmove", hold, { capture: true, passive: false });
  const stopEnd = listen(doc, "touchend", end, true);
  const stopCancel = listen(doc, "touchcancel", end, true);
  releaseTouch = () => {
    stopMove();
    stopEnd();
    stopCancel();
    releaseTouch = () => {};
  };
}

function setHovered(next: ResizableHandleTarget[]): void {
  for (const target of hovered) {
    if (!next.includes(target)) target.hover(false);
  }
  for (const target of next) {
    if (!hovered.includes(target)) target.hover(true);
  }
  hovered = next;
}

/**
 * The cursor shows everywhere while a handle is hovered or dragged, so it stays
 * as the pointer passes over a panel's content. A drag also stops text
 * selection and keeps an iframe from swallowing the moves.
 */
function updateCursor(doc: Document): void {
  const shown = active.length > 0 ? active : hovered;
  // Each write restyles the whole page. A touch drag skips it: it shows no
  // cursor, and its pointer is captured, so an iframe cannot take the moves.
  if (shown.length === 0 || (active.length > 0 && activeTouch)) {
    setPageStyle(doc, "");
    return;
  }
  const first = shown[0];
  const cursor = shown.length > 1 || first === undefined ? "move" : first.cursor();
  const dragging =
    active.length > 0
      ? "user-select:none!important;-webkit-user-select:none!important}iframe,webview{pointer-events:none!important"
      : "";
  setPageStyle(doc, `*,*::before,*::after{cursor:${cursor}!important;${dragging}}`);
}

const sheets = /* @__PURE__ */ new WeakMap<Document, { css: string; set: (css: string) => void }>();

/**
 * One style sheet per document, adopted after the page's own, so its important
 * rules win. Writing a sheet restyles the whole page, so the same text is never
 * written twice.
 */
function setPageStyle(doc: Document, css: string): void {
  let sheet = sheets.get(doc);
  if (sheet === undefined) {
    if (css === "") return;
    sheet = { css: "", set: pageSheet(doc) };
    sheets.set(doc, sheet);
  }
  if (sheet.css === css) return;
  sheet.css = css;
  sheet.set(css);
}

function pageSheet(doc: Document): (css: string) => void {
  try {
    const view = doc.defaultView;
    if (view === null) throw new Error("no view");
    const sheet = new view.CSSStyleSheet();
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
    return (css) => {
      sheet.replaceSync(css);
    };
  } catch {
    // A document that refuses a constructed sheet takes an element instead.
    const style = doc.createElement("style");
    style.dataset["beveloResizable"] = "";
    doc.head.append(style);
    return (css) => {
      style.textContent = css;
    };
  }
}
