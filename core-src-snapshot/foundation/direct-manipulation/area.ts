// The pad: one point in, one normalized position out.
//
// Every direct-manipulation surface that maps a pointer to a value — a
// colour square, a hue strip, a future pad — starts from the same question:
// where inside this element is the point, as fractions of its box. That is
// all this module answers. What the fractions *mean* (saturation, hue, a
// gain knob) belongs to the caller's map; how the pointer session runs
// belongs to the binder.
//
// @experimental — the shape may change in any minor release; it becomes
// @stable when a component ships on it.

/** A position inside a pad, each axis a fraction of the element's box. */
export interface AreaPoint {
  /** 0 at the left edge, 1 at the right. */
  readonly x: number;
  /** 0 at the top edge, 1 at the bottom — physical, not flipped. */
  readonly y: number;
}

export interface AreaRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The pad position a client point names, clamped to the box: a press in the
 * margin or a drag that leaves the element still reports the edge it touched,
 * which is what a slider or a colour square should do. A zero-size box maps
 * to the origin — jsdom's honest answer, and a pad with no layout has no
 * meaningful position anyway.
 */
export function areaPoint(
  clientX: number,
  clientY: number,
  rect: AreaRect,
): AreaPoint {
  const x =
    rect.width <= 0 ? 0 : Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  const y =
    rect.height <= 0 ? 0 : Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
  return { x, y };
}
