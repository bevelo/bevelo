// DOM measurement and capture probes for the image-cropper primitive.
//
// @stable — follows semver.

function viewportOf(input: unknown): HTMLElement | undefined {
  const target = (input as { target?: unknown } | null)?.target;
  if (!(target instanceof Element)) return undefined;
  const viewport = target.closest("[data-viewport]");
  return viewport instanceof HTMLElement ? viewport : undefined;
}

function pointerIdOf(input: unknown): number | undefined {
  const value = (input as { pointerId?: unknown } | null)?.pointerId;
  return typeof value === "number" ? value : undefined;
}

/** The viewport's layout box, the one fact only layout knows. */
export function imageCropperViewportSize(
  input: unknown,
): { readonly width: number; readonly height: number } | undefined {
  const viewport = viewportOf(input);
  if (viewport === undefined) return undefined;
  const rect = viewport.getBoundingClientRect();
  return {
    width: Number.isFinite(rect.width) && rect.width > 0 ? rect.width : 0,
    height: Number.isFinite(rect.height) && rect.height > 0 ? rect.height : 0,
  };
}

/** The pointer's position from the viewport's centre, in pixels. */
export function imageCropperAnchor(
  input: unknown,
  box: { readonly width: number; readonly height: number },
): { readonly x: number; readonly y: number } | undefined {
  const viewport = viewportOf(input);
  if (viewport === undefined) return undefined;
  if (!(box.width > 0) || !(box.height > 0)) return undefined;
  const raw = input as { clientX?: unknown; clientY?: unknown } | null;
  if (typeof raw?.clientX !== "number" || typeof raw.clientY !== "number") return undefined;
  const rect = viewport.getBoundingClientRect();
  return {
    x: raw.clientX - rect.left - box.width / 2,
    y: raw.clientY - rect.top - box.height / 2,
  };
}

/** The pointer's position inside the viewport, from its top left corner. */
export function imageCropperViewportPoint(
  input: unknown,
): { readonly x: number; readonly y: number } | undefined {
  const viewport = viewportOf(input);
  if (viewport === undefined) return undefined;
  const raw = input as { clientX?: unknown; clientY?: unknown } | null;
  if (typeof raw?.clientX !== "number" || typeof raw.clientY !== "number") return undefined;
  const rect = viewport.getBoundingClientRect();
  return { x: raw.clientX - rect.left, y: raw.clientY - rect.top };
}

/** Captures the gesture on the viewport when the browser supports it. */
export function imageCropperCaptureViewport(input: unknown): void {
  const viewport = viewportOf(input);
  const pointerId = pointerIdOf(input);
  if (viewport === undefined || pointerId === undefined) return;
  try {
    viewport.setPointerCapture(pointerId);
  } catch {
    // Synthetic input has no active pointer to capture.
  }
}

/** Releases the viewport's capture. */
export function imageCropperReleaseViewport(input: unknown): void {
  const viewport = viewportOf(input);
  const pointerId = pointerIdOf(input);
  if (viewport === undefined || pointerId === undefined) return;
  try {
    viewport.releasePointerCapture(pointerId);
  } catch {
    // Nothing captured this pointer.
  }
}
