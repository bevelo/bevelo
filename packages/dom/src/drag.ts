// Drag DOM tools that belong to no particular engine: following one pointer on
// the document from press to release, and a copy of the dragged element shown
// above the page. A sortable list, a board or a canvas can all drive them; they
// read rects and points and decide nothing about order.
//
// @experimental — the shape may change in any minor release.

import type { Point, Rect } from "./foundation/platform/viewport";

/**
 * An animator a board hands its drag copy to, so motion is pluggable without dnd
 * depending on a motion engine. `createDragMotion` from `@ui-kit/motion` is one.
 */
export interface DragOverlayMotion {
  /** A CSS easing for rows that move aside. */
  readonly gapEasing?: string;
  readonly gapDurationMs?: number;
  /** The longest a landing may take before the drop settles anyway. */
  readonly settleDurationMs?: number;
  attach(element: HTMLElement, options: {
    readonly grab?: Point;
    readonly reducedMotion?: () => boolean;
    readonly onLanded?: () => void;
  }): DragOverlayAnimator;
}

/** One attached animator: it owns the copy's transform until disposed. */
export interface DragOverlayAnimator {
  pointer(x: number, y: number, atMs: number): void;
  update(frame: {
    readonly offset: Point;
    readonly phase: "dragging" | "settling";
    readonly input: "pointer" | "keyboard" | undefined;
  }): void;
  dispose(): void;
}

/** What a tracked pointer gesture reports, from the document rather than the pressed element. */
export interface PointerGestureHandlers {
  readonly move: (event: PointerEvent) => void;
  readonly up: (event: PointerEvent) => void;
  /** The platform cancelled the pointer, the window lost focus, or Escape was pressed. */
  readonly cancel: (event: PointerEvent | undefined) => void;
}

/**
 * Follows one pointer from press to release on the document.
 *
 * Listening on the pressed element loses the gesture whenever that element
 * leaves the DOM: a framework re-rendering the list, or a virtual list
 * scrolling the row away, drops its pointer capture and the release lands on
 * whatever is under the pointer. The document always sees it. The tracker
 * stops itself after the release or cancel; the returned function stops it
 * early and is safe to call twice.
 */
export function trackPointerGesture(
  document: Document,
  pointerId: number,
  handlers: PointerGestureHandlers,
): () => void {
  const view = document.defaultView;
  let stopped = false;
  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    document.removeEventListener("pointermove", move, true);
    document.removeEventListener("pointerup", up, true);
    document.removeEventListener("pointercancel", cancel, true);
    document.removeEventListener("keydown", key, true);
    view?.removeEventListener("blur", blur);
  };
  const mine = (event: PointerEvent): boolean => !stopped && event.pointerId === pointerId;
  const move = (event: PointerEvent): void => {
    if (mine(event)) handlers.move(event);
  };
  const up = (event: PointerEvent): void => {
    if (!mine(event)) return;
    stop();
    handlers.up(event);
  };
  const cancel = (event: PointerEvent): void => {
    if (!mine(event)) return;
    stop();
    handlers.cancel(event);
  };
  const key = (event: KeyboardEvent): void => {
    if (stopped || (event.key !== "Escape" && event.key !== "Esc")) return;
    event.preventDefault();
    stop();
    handlers.cancel(undefined);
  };
  const blur = (): void => {
    if (stopped) return;
    stop();
    handlers.cancel(undefined);
  };
  document.addEventListener("pointermove", move, true);
  document.addEventListener("pointerup", up, true);
  document.addEventListener("pointercancel", cancel, true);
  document.addEventListener("keydown", key, true);
  view?.addEventListener("blur", blur);
  return stop;
}

/** What a drag overlay needs to follow the gesture. */
export interface DragOverlay {
  /** The copy, for styles a drag sets as it goes. */
  readonly element: HTMLElement;
  /** The fixed-position box the copy started in. For a group this is the group's bounding box. */
  readonly origin: Rect;
  /** Offsets the copy from where it started; a transition glides it there. */
  move(offset: Point, transition?: string): void;
  /** Takes the copy out of the page; safe to call twice. */
  remove(): void;
}

// Longhands, since a shorthand reads empty when its sides differ: inherited
// values the copy loses outside its ancestors, and the box it must keep.
const OVERLAY_KEPT_STYLES = [
  "color",
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "letter-spacing",
  "line-height",
  "text-align",
  "text-transform",
  "direction",
  "background-color",
  "box-shadow",
  ...["top", "right", "bottom", "left"].flatMap((side) => [
    "padding-" + side,
    "border-" + side + "-width",
    "border-" + side + "-style",
    "border-" + side + "-color",
  ]),
  ...["top-left", "top-right", "bottom-right", "bottom-left"].map((corner) => "border-" + corner + "-radius"),
];

function prepareOverlayCopy(element: HTMLElement): HTMLElement {
  const copy = element.cloneNode(true) as HTMLElement;
  for (const node of [copy, ...copy.querySelectorAll("[id], [data-id], [tabindex], input[name], details[name]")]) {
    node.removeAttribute("id");
    node.removeAttribute("data-id");
    node.removeAttribute("tabindex");
    node.removeAttribute("name");
  }
  copy.removeAttribute("style");
  copy.removeAttribute("role");
  copy.setAttribute("aria-hidden", "true");
  const computed = element.ownerDocument.defaultView?.getComputedStyle(element);
  if (computed !== undefined) {
    for (const name of OVERLAY_KEPT_STYLES) copy.style.setProperty(name, computed.getPropertyValue(name));
  }
  copy.style.margin = "0";
  copy.style.boxSizing = "border-box";
  copy.style.overflow = "visible";
  copy.style.pointerEvents = "none";
  return copy;
}

function showInTopLayer(element: HTMLElement): void {
  if ("showPopover" in element) {
    element.popover = "manual";
    try {
      element.showPopover();
    } catch {
      // A popover that failed to open is display: none, so the copy drops the
      // attribute and lets its fixed position and z-index stand in.
      element.removeAttribute("popover");
    }
  }
}

function overlayHandle(element: HTMLElement, origin: Rect): DragOverlay {
  return {
    element,
    origin,
    move(offset, transition) {
      element.style.transition = transition ?? "";
      element.style.transform = "translate3d(" + String(offset.x) + "px, " + String(offset.y) + "px, 0)";
    },
    remove() {
      element.remove();
    },
  };
}

/**
 * Shows a copy of a dragged element above the page at the element's place.
 *
 * A row translated inside an `overflow` container is clipped by it and grows
 * its scroll area, so a row crossing into another scrolling container would
 * vanish. The copy lives in the top layer instead, while the row itself stays
 * in its list for focus, measurement and the framework's own rendering.
 */
export function createDragOverlay(element: HTMLElement, origin: Rect): DragOverlay {
  const document = element.ownerDocument;
  const copy = prepareOverlayCopy(element);
  copy.setAttribute("data-drag-overlay", "");
  copy.inert = true;
  Object.assign(copy.style, {
    position: "fixed",
    inset: "auto",
    left: String(origin.x) + "px",
    top: String(origin.y) + "px",
    width: String(origin.width) + "px",
    height: String(origin.height) + "px",
    zIndex: "2147483647",
    transform: "none",
    willChange: "transform",
  });
  document.body.append(copy);
  showInTopLayer(copy);
  return overlayHandle(copy, origin);
}

/** One row in a drag group: the rendered element and its transform-independent origin. */
export interface DragGroupOverlaySource {
  readonly element: HTMLElement;
  readonly origin: Rect;
}

/**
 * Shows every row in a multi-select drag as one visual group.
 *
 * The rows keep their original relative geometry inside one bounding-box layer,
 * so the primary and cargo cannot drift apart even when a motion animator uses
 * springs or pointer velocity. The layer is the element the animator moves;
 * every row inside it is only a positioned clone.
 */
export function createDragGroupOverlay(sources: readonly DragGroupOverlaySource[]): DragOverlay {
  if (sources.length === 0) throw new Error("createDragGroupOverlay requires at least one row");
  const first = sources[0];
  if (first === undefined) throw new Error("createDragGroupOverlay requires at least one row");
  const document = first.element.ownerDocument;
  const left = Math.min(...sources.map((source) => source.origin.x));
  const top = Math.min(...sources.map((source) => source.origin.y));
  const right = Math.max(...sources.map((source) => source.origin.x + source.origin.width));
  const bottom = Math.max(...sources.map((source) => source.origin.y + source.origin.height));
  const origin: Rect = { x: left, y: top, width: right - left, height: bottom - top };

  const layer = document.createElement("div");
  layer.setAttribute("data-drag-overlay", "");
  layer.setAttribute("data-drag-group", "");
  layer.setAttribute("aria-hidden", "true");
  layer.inert = true;
  Object.assign(layer.style, {
    position: "fixed",
    inset: "auto",
    left: String(origin.x) + "px",
    top: String(origin.y) + "px",
    width: String(origin.width) + "px",
    height: String(origin.height) + "px",
    margin: "0",
    overflow: "visible",
    pointerEvents: "none",
    zIndex: "2147483647",
    transform: "none",
    willChange: "transform",
  });

  for (const source of sources) {
    const copy = prepareOverlayCopy(source.element);
    copy.setAttribute("data-drag-overlay-item", "");
    Object.assign(copy.style, {
      position: "absolute",
      left: String(source.origin.x - origin.x) + "px",
      top: String(source.origin.y - origin.y) + "px",
      width: String(source.origin.width) + "px",
      height: String(source.origin.height) + "px",
    });
    layer.append(copy);
  }

  document.body.append(layer);
  showInTopLayer(layer);
  return overlayHandle(layer, origin);
}
