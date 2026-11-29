// DOM target, measurement and pointer-capture probes for the resizable primitive.
//
// @stable — follows semver.

export type ResizableDomDirection = "horizontal" | "vertical";

function targetElement(input: unknown): Element | undefined {
  const target = (input as { target?: unknown } | null)?.target;
  return target instanceof Element ? target : undefined;
}

function pointerIdOf(input: unknown): number | undefined {
  const value = (input as { pointerId?: unknown } | null)?.pointerId;
  return typeof value === "number" ? value : undefined;
}

/** The group's length along the layout axis, measured from the event's group. */
export function resizableGroupExtent(input: unknown, direction: ResizableDomDirection): number {
  const group = targetElement(input)?.closest('[data-part="resizable"]');
  if (!(group instanceof HTMLElement)) return 0;
  return direction === "horizontal" ? Math.max(0, group.clientWidth) : Math.max(0, group.clientHeight);
}

/** Focuses and captures the separator a drag starts on. False when the press is not one. */
export function resizablePrepareDrag(input: unknown): boolean {
  const handle = targetElement(input)?.closest('[data-part="handle"]');
  const pointerId = pointerIdOf(input);
  if (!(handle instanceof HTMLElement) || pointerId === undefined) return false;
  handle.focus();
  try {
    handle.setPointerCapture(pointerId);
  } catch {
    // Synthetic input has no active pointer to capture.
  }
  return true;
}

/** Releases the pointer capture a resizable drag took. */
export function resizableReleaseDrag(input: unknown): void {
  const handle = targetElement(input)?.closest('[data-part="handle"]');
  const pointerId = pointerIdOf(input);
  if (!(handle instanceof HTMLElement) || pointerId === undefined) return;
  try {
    handle.releasePointerCapture(pointerId);
  } catch {
    // Nothing captured this pointer; releasing is already the desired state.
  }
}
