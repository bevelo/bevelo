// A scrub area for a number input: pressing on the element and dragging steps
// the value, one step per `pixelsPerStep` pixels travelled. Pointer capture
// keeps the drag alive outside the element, and the leftover distance carries
// over between moves so a slow drag still steps.
//
// The binding owns only the pointer facts. The value change is the caller's
// `step`, which in every adapter is the number input primitive's own `step`,
// so clamping, precision and the change report stay the primitive's.
//
// Internal module: not a public subpath.

/** Where a scrub is, as the area's cursor needs it. */
export interface NumberScrubState {
  readonly scrubbing: boolean;
  /** The pointer's last client position. */
  readonly x: number;
  readonly y: number;
}

export interface NumberScrubOptions {
  /** Moves the value by whole steps; negative steps go down. */
  readonly step: (steps: number) => void;
  /** Whether the input refuses changes right now (disabled or read-only). */
  readonly blocked: () => boolean;
  /** Which drag axis steps the value. Up and right step up. */
  readonly direction?: "horizontal" | "vertical" | undefined;
  /** Pixels of travel per step; at least 1. */
  readonly pixelsPerStep?: number | undefined;
  /** Each change of the scrub state: its start, every move and its end. */
  readonly onScrub?: ((state: NumberScrubState) => void) | undefined;
}

/**
 * The whole steps `distance` pixels of travel make, and the distance left
 * over for the next move.
 */
export function scrubSteps(distance: number, pixelsPerStep: number): { readonly steps: number; readonly rest: number } {
  const threshold = Math.max(1, pixelsPerStep);
  const steps = Math.trunc(distance / threshold);
  return { steps, rest: distance - steps * threshold };
}

/** Binds a scrub area to `element`; the return detaches it. */
export function bindNumberScrub(element: HTMLElement, options: NumberScrubOptions): () => void {
  let active = false;
  let last = 0;
  let carried = 0;
  const vertical = (): boolean => options.direction === "vertical";
  const report = (scrubbing: boolean, event: PointerEvent): void =>
    options.onScrub?.({ scrubbing, x: event.clientX, y: event.clientY });

  const down = (event: PointerEvent): void => {
    if (event.defaultPrevented || event.button !== 0 || options.blocked()) return;
    event.preventDefault();
    try {
      element.setPointerCapture?.(event.pointerId);
    } catch {
      // A synthetic pointer has no capture to take; the drag still works inside the element.
    }
    active = true;
    carried = 0;
    last = vertical() ? event.clientY : event.clientX;
    element.setAttribute("data-scrubbing", "");
    report(true, event);
  };
  const move = (event: PointerEvent): void => {
    if (!active) return;
    const coordinate = vertical() ? event.clientY : event.clientX;
    const travelled = vertical() ? last - coordinate : coordinate - last;
    last = coordinate;
    const { steps, rest } = scrubSteps(carried + travelled, options.pixelsPerStep ?? 8);
    carried = rest;
    if (steps !== 0) options.step(steps);
    report(true, event);
  };
  const end = (event: PointerEvent): void => {
    if (!active) return;
    active = false;
    carried = 0;
    element.removeAttribute("data-scrubbing");
    try {
      element.releasePointerCapture?.(event.pointerId);
    } catch {
      // Nothing was captured for a synthetic pointer.
    }
    report(false, event);
  };

  element.addEventListener("pointerdown", down);
  element.addEventListener("pointermove", move);
  element.addEventListener("pointerup", end);
  element.addEventListener("pointercancel", end);
  return () => {
    element.removeEventListener("pointerdown", down);
    element.removeEventListener("pointermove", move);
    element.removeEventListener("pointerup", end);
    element.removeEventListener("pointercancel", end);
    element.removeAttribute("data-scrubbing");
  };
}
