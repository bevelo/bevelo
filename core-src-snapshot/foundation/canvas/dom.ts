// The one file in this domain that touches a document: it measures a canvas,
// writes its backing store, and tells a host when the size the model describes
// has changed.
//
// It takes the element and the window as arguments rather than reaching for the
// globals, which is what keeps every other file in the folder a function of
// values and these functions a function of a DOM. The split matters for the same
// reason it does in platform: a component can call the maths during a render and
// a test can assert the awkward cases (a hidden surface, a print-time ratio of
// zero, a browser with no ResizeObserver) without pretending to be a browser.
//
// The observer deliberately does not call back while binding. A callback during
// setup is a state write during a render, and the platform domain's bindings made
// the same choice for the same reason.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { Size } from "../direct-manipulation/geometry";
import type { CanvasSizing, CanvasSizingOptions } from "./size";
import { canvasSizing, sameSizing, usableDpr } from "./size";

/** The constructors as the window exposes them, read off the window rather than
 * the global scope so a test can install one on the window it passes. */
interface ResizeObserverLike {
  observe(target: Element): void;
  disconnect(): void;
}
type ResizeObserverCtor = new (callback: () => void) => ResizeObserverLike;

function finiteSide(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * The element's size in CSS pixels.
 *
 * `getBoundingClientRect` is used rather than `clientWidth` because a canvas
 * scaled by a stylesheet (a zoomed board, a scaled page) must be drawn at the
 * size it is *painted*, not the size its layout box has. A hidden element
 * reports zeros, which the size model reads as "nothing to paint".
 */
export function readCanvasCssSize(element: Element): Size {
  const rect = element.getBoundingClientRect();
  return { width: finiteSide(rect.width), height: finiteSide(rect.height) };
}

/** The device pixel ratio the window draws at, with an unusable value read as 1
 * (a page being printed reports 0). */
export function readDevicePixelRatio(view: Window): number {
  return usableDpr(view.devicePixelRatio);
}

/**
 * Writes a sizing's backing store onto a canvas, and reports whether it wrote.
 *
 * Assigning `width` or `height` clears the bitmap and resets the context even
 * when the number is the value it already had, so a repaint loop that computes a
 * sizing every frame must compare first. Both sides are written together when
 * either changed because one assignment already cleared the canvas.
 */
export function applyCanvasSizing(canvas: HTMLCanvasElement, sizing: CanvasSizing): boolean {
  const width = Math.round(sizing.backing.width);
  const height = Math.round(sizing.backing.height);
  if (canvas.width === width && canvas.height === height) {
    return false;
  }
  canvas.width = width;
  canvas.height = height;
  return true;
}

/** What a sizing pass produced. */
export interface CanvasSync {
  /** The size model for the canvas as it is now. */
  readonly sizing: CanvasSizing;
  /** Whether the backing store was written, which is also whether the canvas
   * was cleared and needs a full repaint. */
  readonly resized: boolean;
}

/** Measures a canvas and brings its backing store in line with its CSS size. */
export function syncCanvasSizing(
  canvas: HTMLCanvasElement,
  view: Window,
  options?: CanvasSizingOptions,
): CanvasSync {
  const sizing = canvasSizing(readCanvasCssSize(canvas), readDevicePixelRatio(view), options);
  return { sizing, resized: applyCanvasSizing(canvas, sizing) };
}

/**
 * Calls `onChange` whenever the canvas's size model changes — a layout resize or
 * a device pixel ratio change, which is what a browser zoom or a monitor move
 * reports.
 *
 * Only changes are reported: a resize observer fires for the size an element
 * already has often enough (a sibling's transition, a scroll container's
 * fractional rounding) that forwarding every notification would repaint for
 * nothing. The ratio is watched through a `resolution` media query, because a
 * page has no ratio-change event; the query is re-bound after each change
 * because it names the ratio it matched. A window with no observer and no query
 * support still gets the window's own resize event, and the size comparison
 * keeps that from firing on every unrelated resize.
 *
 * Returns a cleanup function. Nothing is called during binding.
 */
export function bindCanvasResize(
  canvas: HTMLCanvasElement,
  view: Window,
  onChange: (sizing: CanvasSizing) => void,
  options?: CanvasSizingOptions,
): () => void {
  let current = canvasSizing(readCanvasCssSize(canvas), readDevicePixelRatio(view), options);
  const notify = (): void => {
    const next = canvasSizing(readCanvasCssSize(canvas), readDevicePixelRatio(view), options);
    if (sameSizing(current, next)) {
      return;
    }
    current = next;
    onChange(next);
  };

  const resizeCtor = (view as unknown as { readonly ResizeObserver?: ResizeObserverCtor })
    .ResizeObserver;
  const observer = resizeCtor === undefined ? undefined : new resizeCtor(notify);
  if (observer === undefined) {
    view.addEventListener("resize", notify);
  } else {
    observer.observe(canvas);
  }

  let stopRatio: (() => void) | undefined;
  const query = view.matchMedia;
  if (typeof query === "function") {
    let list: MediaQueryList | undefined;
    const watch = (): void => {
      stopRatio?.();
      list = query.call(view, "(resolution: " + String(usableDpr(view.devicePixelRatio)) + "dppx)");
      const onRatio = (): void => {
        // The query names the ratio that stopped matching, so it is replaced
        // before the change is reported: a page zoom moves it again immediately.
        watch();
        notify();
      };
      if (typeof list.addEventListener === "function") {
        list.addEventListener("change", onRatio);
        stopRatio = () => list?.removeEventListener("change", onRatio);
      } else if (typeof list.addListener === "function") {
        list.addListener(onRatio);
        stopRatio = () => list?.removeListener(onRatio);
      }
    };
    watch();
  }

  return () => {
    observer?.disconnect();
    view.removeEventListener("resize", notify);
    stopRatio?.();
    stopRatio = undefined;
  };
}
