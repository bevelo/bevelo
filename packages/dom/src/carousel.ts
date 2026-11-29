// DOM measurement and capture probes for the carousel primitive.
//
// @stable — follows semver.

function targetElement(input: unknown): Element | undefined {
  const target = (input as { target?: unknown } | null)?.target;
  return target instanceof Element ? target : undefined;
}

function regionOf(input: unknown): HTMLElement | undefined {
  const region = targetElement(input)?.closest('[data-part="region"]');
  return region instanceof HTMLElement ? region : undefined;
}

function viewportOf(input: unknown): HTMLElement | undefined {
  const viewport = targetElement(input)?.closest('[data-part="viewport"]');
  return viewport instanceof HTMLElement ? viewport : undefined;
}

function pointerIdOf(input: unknown): number | undefined {
  const value = (input as { pointerId?: unknown } | null)?.pointerId;
  return typeof value === "number" ? value : undefined;
}

/** One slide's travel in pixels, measured by the adapter. */
export function carouselViewportExtent(input: unknown, vertical: boolean): number {
  const viewport = viewportOf(input);
  if (viewport === undefined) return 0;
  const size = vertical ? viewport.clientHeight : viewport.clientWidth;
  return Number.isFinite(size) && size > 0 ? size : 0;
}

/** Captures the gesture on the carousel region when the browser supports it. */
export function carouselCaptureRegion(input: unknown): void {
  const region = regionOf(input);
  const pointerId = pointerIdOf(input);
  if (region === undefined || pointerId === undefined) return;
  try {
    region.setPointerCapture(pointerId);
  } catch {
    // Synthetic input has no active pointer to capture.
  }
}

/** Releases the carousel region's capture. */
export function carouselReleaseRegion(input: unknown): void {
  const region = regionOf(input);
  const pointerId = pointerIdOf(input);
  if (region === undefined || pointerId === undefined) return;
  try {
    region.releasePointerCapture(pointerId);
  } catch {
    // Nothing captured this pointer.
  }
}
