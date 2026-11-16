// A viewport over a duration: the maths a scrubbable, zoomable timeline needs,
// with no DOM and no clock.
//
// The model is deliberately two numbers and two conversions. `zoom` is pixels
// per millisecond, so the same time always maps to the same distance on the
// rail regardless of the duration; `panMs` is the time at the left edge, so the
// viewport can be described without knowing how wide the element is. The
// conversions are that pair inverted, and the setters are where the clamping
// lives, so a pointer handler can call them with anything and get a usable
// viewport back rather than an exception mid-gesture.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/**
 * How far the timeline is zoomed in, in pixels per millisecond. The range is
 * fixed: 1 px/ms is a full-day rail on a wide screen, and 40 px/ms is a
 * frame-level view for motion work. Below 1 the whole duration stops looking
 * like a time axis; above 40 a millisecond is larger than a frame.
 */
const MIN_ZOOM = 1;
const MAX_ZOOM = 40;

/** Which time the left edge of the viewport shows, in milliseconds. */
export interface TimelineOptions {
  /** The total span the timeline covers, in milliseconds. Must be finite and >= 0. */
  readonly durationMs: number;
  /** Pixels per millisecond, clamped into [1, 40]. Defaults to 1. */
  readonly zoom?: number;
  /** The time at the left edge, clamped into [0, durationMs]. Defaults to 0. */
  readonly panMs?: number;
}

/**
 * A mutable viewport over a duration.
 *
 * Setters return nothing: they are called from pointer handlers, which do not
 * need a value and cannot do anything with a throw. Reads are the two numbers
 * the renderer needs (`scale`, `offset`) plus the two conversions.
 *
 * Clamping rules, all applied at the setter:
 * - zoom is clamped into [1, 40]; a non-finite factor is treated as the minimum.
 * - panMs is clamped into [0, durationMs]; a non-finite pan is treated as 0.
 * - durationMs is clamped to >= 0; a non-finite duration leaves it unchanged.
 * The clamp is the only place time and distance are related: because the
 * viewport width is not part of this model, pan may sit anywhere in the
 * duration, including so close to the end that the rail shows past it.
 */
export interface Timeline {
  /** Pixels per millisecond, always within [1, 40]. */
  scale(): number;
  /** The x coordinate of time 0, in pixels; negative once pan has moved right. */
  offset(): number;
  /**
   * The time at a horizontal position, clamped into [0, durationMs].
   *
   * Clamping is what makes scrubbing feel right: a pointer dragged past either
   * end parks the playhead at that end instead of reporting a time outside the
   * track. A non-finite x has no time to report and returns 0, the same "start"
   * answer `insertionFor` gives for a broken coordinate.
   */
  timeAt(x: number): number;
  /** The horizontal position of a time, in pixels. Linear and unclamped. */
  xAt(time: number): number;
  /**
   * Zooms to `factor` pixels per millisecond while keeping the time under
   * `anchorX` where it is — the "zoom around the pointer" rule. The anchor's
   * time is captured before the zoom changes, then pan is solved from it and
   * clamped, so zooming at either edge is still stable.
   */
  zoomTo(factor: number, anchorX: number): void;
  /** Moves the viewport so its left edge shows `ms`, clamped into the duration. */
  panTo(ms: number): void;
  /** Changes the duration, clamped to >= 0, and re-clamps pan into the new span. */
  setDuration(ms: number): void;
}

/** A finite value clamped into [min, max]; anything non-finite becomes min. */
function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Creates a timeline viewport.
 *
 * A duration is required because every clamp is relative to it, and a broken
 * duration is a caller error: it throws a RangeError rather than silently
 * producing a timeline that cannot be panned. Initial zoom and pan are clamped
 * like later updates, so passing them is never a way to sneak past the rules.
 */
export function createTimeline(options: TimelineOptions): Timeline {
  if (!Number.isFinite(options.durationMs) || options.durationMs < 0) {
    throw new RangeError(
      "timeline durationMs must be a finite number >= 0, received " + String(options.durationMs),
    );
  }
  let duration = options.durationMs;
  let zoom = clamp(options.zoom ?? MIN_ZOOM, MIN_ZOOM, MAX_ZOOM);
  let pan = clamp(options.panMs ?? 0, 0, duration);

  return {
    scale: () => zoom,
    offset: () => -pan * zoom,
    timeAt(x: number): number {
      if (!Number.isFinite(x)) return 0;
      return clamp(pan + x / zoom, 0, duration);
    },
    xAt: (time: number) => (time - pan) * zoom,
    zoomTo(factor: number, anchorX: number): void {
      // The anchor's time is read before the scale changes; a broken anchor has
      // no position to hold and is treated as the left edge.
      const anchor = Number.isFinite(anchorX) ? anchorX : 0;
      const time = pan + anchor / zoom;
      zoom = clamp(factor, MIN_ZOOM, MAX_ZOOM);
      pan = clamp(time - anchor / zoom, 0, duration);
    },
    panTo(ms: number): void {
      pan = clamp(ms, 0, duration);
    },
    setDuration(ms: number): void {
      if (!Number.isFinite(ms)) return;
      duration = Math.max(0, ms);
      pan = clamp(pan, 0, duration);
    },
  };
}
