// A picker that scrolls, like a wheel of hours: the tick nearest the centre is the
// value, a wheel burst is a gesture that ends in a fling, and the fling settles on the
// tick it lands nearest. The reference kit binds this to an element — measuring every
// option's centre, listening for scrollend and pointerup, writing `--picker-offset` —
// and the measuring half has to exist once per surface, while the arithmetic has to
// exist once, full stop. What can be wrong in a way a reader notices is the
// arithmetic: which tick is nearest, what a fling settles on, where a wrapped wheel
// starts again, and which ticks a renderer creates. That is this file; the element
// keeps the scroll position.
//
// Four decisions shape it.
//
// The unit is the tick, not the pixel. Positions, distances and velocities are all in
// ticks, and the two functions that cross into pixels (`pickerIndexAtOffset`,
// `pickerOffsetOfIndex`) are the only place a `step` appears. A module that mixed the
// two invents an off-by-a-row every time a host changes a row height.
//
// Time is a parameter. A wheel burst is a gesture only because its samples are close
// together, and a fling is only a fling because it was fast: both are decided from the
// timestamps the caller passes, so a test drives a whole gesture without a timer and a
// server-rendered picker has no clock to install. Rejected alternative: sampling with
// `performance.now()` inside, which is the reference's shape and is why its picker
// cannot be tested without a DOM.
//
// Velocity is projected geometrically, with UIScrollView's deceleration: a release at
// v ticks a second coasts `v/1000 * r/(1-r)` ticks when the velocity keeps a factor
// `r` per millisecond. That is one multiplication and it settles where a reader
// expects a wheel to; a spring integrator (which @bevelo/motion has) would need a
// duration and a sampling frame for the same answer. Rejected alternative: importing
// the motion package's projection into a lists module.
//
// A fast fling moves at least one tick, even when the coast is shorter than half a
// tick: a reader who flicks expects the value to change, and a wheel that snaps back
// to where it started reads as "the flick was ignored". A slow drag does not — it
// settles on the nearest tick, which is what makes fine positioning possible.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** Ticks drawn each side of the centre when the caller gives neither a radius nor a viewport. */
export const DEFAULT_TICKS = 3;

/** Milliseconds of quiet that ends a wheel gesture, for a platform without `scrollend`. */
export const DEFAULT_SETTLE = 120;

/** UIScrollView's normal deceleration, per millisecond: the fraction of the velocity kept
 * each millisecond. */
export const DEFAULT_DECELERATION = 0.998;

/** Ticks per second at which a release stops being a stop and becomes a fling. */
export const DEFAULT_FLING_VELOCITY = 8;

/**
 * The picker's size: how many ticks it has, and how far apart they are.
 * @experimental
 */
export interface PickerGeometry {
  /** Ticks in the data. A non-integer, negative or non-finite count reads as no ticks. */
  readonly count: number;
  /** Pixels between neighbouring tick centres. Defaults to 1, for a caller already working in ticks. */
  readonly step?: number;
}

/** A count of ticks that can be indexed: a whole number, or none. */
function ticksOf(count: number): number {
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

/** A step that can divide pixels: non-finite and zero read as one, so a broken measurement
 * cannot produce an infinite index. */
function stepOf(step: number | undefined): number {
  return step !== undefined && Number.isFinite(step) && step !== 0 ? step : 1;
}

/** A tick position that can be laid out: a broken one reads as the first tick rather than as a crash. */
function positionOf(position: number): number {
  return Number.isFinite(position) ? position : 0;
}

/** A position folded onto the ring of `count` ticks, and never `-0`, which a value
 * comparison would call a different tick. */
function wrapInto(value: number, count: number): number {
  const wrapped = value % count;
  return wrapped < 0 ? wrapped + count : wrapped + 0;
}

/**
 * The pixel offset of a tick's centre from the centre of tick 0, for positioning a
 * scroller at a value.
 * @experimental
 */
export function pickerOffsetOfIndex(geometry: PickerGeometry, index: number): number {
  return positionOf(index) * stepOf(geometry.step);
}

/**
 * The fractional tick at a pixel offset from the centre of tick 0: 2 at tick 2's
 * centre, 2.5 halfway to tick 3, negative above (or left of) the first tick. The
 * mapping is not clamped — `pickerIndex` and `pickerTicks` decide what a position
 * outside the ring means — because a scroller briefly reports one while it is being
 * dragged.
 * @experimental
 */
export function pickerIndexAtOffset(geometry: PickerGeometry, offset: number): number {
  return positionOf(offset) / stepOf(geometry.step);
}

/**
 * How a nearest tick is chosen.
 * @experimental
 */
export interface PickerIndexInput {
  /** Ticks in the data. */
  readonly count: number;
  /** The fractional tick position to snap from. */
  readonly position: number;
  /** Whether the ticks are a ring: past the last one comes the first. */
  readonly wrap?: boolean;
  /** Whether a tick cannot settle. Disabled ticks are stepped over, in the direction the position leans. */
  readonly isDisabled?: (index: number) => boolean;
}

/**
 * The tick nearest a fractional position, skipping the ones that cannot settle, or -1
 * when no tick exists or every tick is disabled.
 *
 * A position exactly half a tick from two ticks goes to the higher one. That is a
 * decision about a tie, and it has to be one: a picker whose value depended on which
 * direction the reader arrived from would move a value the reader did not ask to move.
 * A fling is different, and `pickerSettle` is where the direction is allowed to matter.
 * @experimental
 */
export function pickerIndex(input: PickerIndexInput): number {
  const count = ticksOf(input.count);
  if (count === 0) {
    return -1;
  }
  const position = positionOf(input.position);
  const wrap = input.wrap === true;
  // A position outside the data snaps from the end it is past. Searching outward from
  // the clamped end instead of from the arithmetic midpoint keeps the walk bounded by
  // the number of ticks, which is what a disabled run at the end of a long list costs.
  const base = wrap
    ? Math.round(position)
    : Math.min(count - 1, Math.max(0, Math.round(position)));
  const lean = position >= base ? 1 : -1;
  const tried = new Set<number>();
  for (let distance = 0; distance <= count; distance += 1) {
    const candidates = [base + distance * lean, base - distance * lean];
    for (const candidate of candidates) {
      const index = wrap ? wrapInto(candidate, count) : candidate;
      if (index < 0 || index >= count || tried.has(index)) {
        continue;
      }
      tried.add(index);
      if (input.isDisabled?.(index) !== true) {
        return index;
      }
    }
  }
  return -1;
}

/**
 * A release: where the wheel is, and what the gesture still owes it.
 * @experimental
 */
export interface PickerSettleInput {
  /** Ticks in the data. */
  readonly count: number;
  /** The fractional tick position the gesture ended at. */
  readonly position: number;
  /** Ticks the gesture still owes, when the caller has already projected them. */
  readonly distance?: number;
  /** Ticks per second at release; a coast is projected from this when `distance` owes nothing. */
  readonly velocity?: number;
  /** Whether the ticks are a ring. */
  readonly wrap?: boolean;
  /** Whether a tick cannot settle. */
  readonly isDisabled?: (index: number) => boolean;
  /** Per-millisecond velocity retention; {@link DEFAULT_DECELERATION} by default. */
  readonly deceleration?: number;
  /** Ticks per second that count as a fling; {@link DEFAULT_FLING_VELOCITY} by default. */
  readonly flingVelocity?: number;
}

/**
 * What a release settles on.
 * @experimental
 */
export interface PickerSettle {
  /** The tick that settles, in `[0, count)`; -1 when no tick exists or none can settle. */
  readonly index: number;
  /** Where the wheel scrolls to centre it, on the input's own axis: a wrapped fling past
   * the end stays past the end until the layout wraps it, so the wheel never animates
   * backwards through the whole ring. */
  readonly target: number;
}

/**
 * The first tick that can settle, walking from `start` in one direction and wrapping
 * when the ring does. A forced fling step cannot use `pickerIndex`, which leans by
 * where the fraction sits rather than by where the gesture was going: a flick that
 * lands on a disabled tick must step on in the direction of travel, not back.
 */
function stepTowards(
  count: number,
  start: number,
  direction: 1 | -1,
  wrap: boolean,
  isDisabled: ((index: number) => boolean) | undefined,
): number {
  for (let distance = 0; distance < count; distance += 1) {
    const candidate = start + direction * distance;
    const index = wrap ? wrapInto(candidate, count) : candidate;
    if (index >= 0 && index < count && isDisabled?.(index) !== true) {
      return index;
    }
  }
  return -1;
}

/** The ticks a release owes, from the caller's distance or else from the projected velocity. */
function coastOf(input: PickerSettleInput): number {
  const distance = input.distance;
  if (distance !== undefined && Number.isFinite(distance) && distance !== 0) {
    return distance;
  }
  const velocity = input.velocity;
  if (velocity === undefined || !Number.isFinite(velocity)) {
    return 0;
  }
  const retention = input.deceleration;
  const rate =
    retention !== undefined && Number.isFinite(retention) && retention > 0 && retention < 1
      ? retention
      : DEFAULT_DECELERATION;
  return (velocity / 1000) * (rate / (1 - rate));
}

/**
 * Where a wheel comes to rest after a gesture: the tick its coast lands nearest,
 * stepping over ticks that cannot settle.
 *
 * "Nearest" is not the whole answer, for the reason the module header gives: a fling
 * fast enough to be a fling moves at least one tick, even when the projected coast is
 * only a third of a tick, because a flick that leaves the value where it was reads as a
 * broken wheel. A gesture that owes nothing at all (velocity 0 and no distance) is not a
 * fling, however it ended, so a picker that is already at rest stays where it is.
 * @experimental
 */
export function pickerSettle(input: PickerSettleInput): PickerSettle {
  const count = ticksOf(input.count);
  const position = positionOf(input.position);
  const coast = coastOf(input);
  if (count === 0) {
    return { index: -1, target: position };
  }
  const released = input.velocity;
  const velocity = released !== undefined && Number.isFinite(released) ? released : 0;
  const limit = input.flingVelocity;
  const threshold = limit !== undefined && Number.isFinite(limit) ? limit : DEFAULT_FLING_VELOCITY;
  const wrap = input.wrap === true;
  const nearest = pickerIndex({
    count,
    position,
    wrap,
    ...(input.isDisabled === undefined ? {} : { isDisabled: input.isDisabled }),
  });
  const landed = pickerIndex({
    count,
    position: position + coast,
    wrap,
    ...(input.isDisabled === undefined ? {} : { isDisabled: input.isDisabled }),
  });
  if (landed === -1 || nearest === -1) {
    return { index: -1, target: position };
  }
  const direction = coast > 0 ? 1 : coast < 0 ? -1 : velocity > 0 ? 1 : velocity < 0 ? -1 : 0;
  const flick =
    Math.abs(velocity) >= threshold || (input.distance !== undefined && Math.abs(coast) >= 0.5);
  const forced =
    flick && direction !== 0 && landed === nearest
      ? stepTowards(count, nearest + direction, direction, wrap, input.isDisabled)
      : -1;
  const index = forced === -1 ? landed : forced;
  const target = wrap
    ? index + Math.round((Math.round(position + coast) - index) / count) * count
    : index;
  return { index, target };
}

/**
 * A wheel gesture in progress: where it has the wheel, how fast it was moving and when
 * it last moved.
 * @experimental
 */
export interface PickerMotion {
  /** The fractional tick position at the centre. */
  readonly position: number;
  /** Ticks per second, as the last sample measured it. */
  readonly velocity: number;
  /** When the last sample arrived, on the caller's clock. */
  readonly at: number;
}

/**
 * One wheel sample.
 * @experimental
 */
export interface PickerWheelInput {
  /** The wheel delta in pixels: positive scrolls down, which moves the tick position up. */
  readonly delta: number;
  /** When the sample arrived, on the caller's clock. */
  readonly at: number;
}

/**
 * What a wheel sample has to be read against.
 * @experimental
 */
export interface PickerWheelOptions {
  /** Ticks in the data; without wrap, the position stops at the ends. */
  readonly count: number;
  /** Pixels between ticks. Defaults to 1. */
  readonly step?: number;
  /** Whether the ticks are a ring. */
  readonly wrap?: boolean;
}

/**
 * The gesture after one wheel sample.
 *
 * The velocity is this sample's distance over the time since the last one, not a
 * smoothed estimate over a window: the machine only needs it to answer "was that a
 * fling", and a window would be state the host has to carry and a second source of
 * truth for the direction. A sample in the same millisecond as the last one keeps the
 * previous velocity instead of dividing by zero, and a zero delta resets it, because a
 * wheel that stopped is not still flinging. Rejected alternative: a velocity tracker
 * like the reference's, which exists to smooth a stream of samples the browser already
 * smoothed.
 *
 * Without wrap, the position is clamped to the ends as the samples arrive. Letting it
 * drift past the last tick and snapping back at rest is a visible jump; with wrap it
 * keeps going and `pickerTicks` folds it onto the ring.
 * @experimental
 */
export function pickerWheel(
  motion: PickerMotion,
  input: PickerWheelInput,
  options: PickerWheelOptions,
): PickerMotion {
  const step = stepOf(options.step);
  const delta = Number.isFinite(input.delta) ? input.delta / step : 0;
  const at = positionOf(input.at);
  const count = ticksOf(options.count);
  const moved = positionOf(motion.position) + delta;
  const position =
    options.wrap === true || count === 0 ? moved : Math.min(count - 1, Math.max(0, moved));
  const elapsed = at - positionOf(motion.at);
  // A clock that stood still cannot measure a speed; the last one is still the truth
  // about the gesture so far, and a zero delta is a stopped wheel.
  const velocity =
    elapsed > 0 ? (delta / elapsed) * 1000 : delta === 0 ? 0 : motion.velocity;
  return { position, velocity, at };
}

/**
 * What a rest has to be read against.
 * @experimental
 */
export interface PickerRestOptions {
  /** Ticks in the data. */
  readonly count: number;
  /** Whether the ticks are a ring. */
  readonly wrap?: boolean;
  /** Whether a tick cannot settle. */
  readonly isDisabled?: (index: number) => boolean;
  /** Per-millisecond velocity retention, for the coast; {@link DEFAULT_DECELERATION} by default. */
  readonly deceleration?: number;
  /** Ticks per second that count as a fling; {@link DEFAULT_FLING_VELOCITY} by default. */
  readonly flingVelocity?: number;
  /** Milliseconds of quiet that ends the gesture; {@link DEFAULT_SETTLE} by default. */
  readonly settle?: number;
}

/**
 * Where the wheel settles, or `null` while the gesture is still going.
 *
 * The gesture is over when the caller's clock is `settle` milliseconds past the last
 * sample; a clock that went backwards counts as still going, because a picker that
 * settles on a fling that has not ended yet is worse than one that settles late. This
 * is the reference's 120 ms rest timeout, minus the timer the reference needs to know
 * the browser has stopped scrolling.
 * @experimental
 */
export function pickerRest(
  motion: PickerMotion,
  at: number,
  options: PickerRestOptions,
): PickerSettle | null {
  const settle =
    options.settle !== undefined && Number.isFinite(options.settle) && options.settle >= 0
      ? options.settle
      : DEFAULT_SETTLE;
  if (positionOf(at) - positionOf(motion.at) < settle) {
    return null;
  }
  return pickerSettle({
    count: options.count,
    position: motion.position,
    velocity: motion.velocity,
    ...(options.wrap === undefined ? {} : { wrap: options.wrap }),
    ...(options.isDisabled === undefined ? {} : { isDisabled: options.isDisabled }),
    ...(options.deceleration === undefined ? {} : { deceleration: options.deceleration }),
    ...(options.flingVelocity === undefined ? {} : { flingVelocity: options.flingVelocity }),
  });
}

/**
 * How many ticks a renderer creates each side of the centre.
 * @experimental
 */
export interface PickerTicksInput {
  /** Ticks in the data. */
  readonly count: number;
  /** The fractional tick position at the centre. */
  readonly position: number;
  /** How many ticks each side of the centre; derived from `viewport` and `step` when
   * absent, else {@link DEFAULT_TICKS}. */
  readonly radius?: number;
  /** The picker's visible size in pixels, with `step`, for deriving the radius. */
  readonly viewport?: number;
  /** Pixels between ticks, for deriving the radius. */
  readonly step?: number;
  /** Whether the ticks are a ring. */
  readonly wrap?: boolean;
}

/**
 * One tick to render.
 * @experimental
 */
export interface PickerTick {
  /** The tick's index in the data. */
  readonly index: number;
  /** Distance from the centre, in ticks: negative above or to the left. */
  readonly offset: number;
}

/**
 * The ticks to create, in the order they are painted.
 * @experimental
 */
export interface PickerTicks {
  /** The fractional position they were laid out for, which an offset is relative to. */
  readonly position: number;
  /** The ticks, in order from the lowest offset. */
  readonly ticks: readonly PickerTick[];
}

/** How many ticks each side of the centre fit in a viewport, plus the one the list
 * window's overscan argument would add. */
function radiusOf(input: PickerTicksInput): number {
  if (input.radius !== undefined && Number.isFinite(input.radius) && input.radius >= 0) {
    return Math.floor(input.radius);
  }
  const viewport = input.viewport;
  const step = stepOf(input.step);
  if (viewport !== undefined && Number.isFinite(viewport) && viewport > 0) {
    return Math.max(1, Math.ceil(viewport / 2 / step) + 1);
  }
  return DEFAULT_TICKS;
}

/**
 * The ticks a renderer creates for a position, each with its distance from the centre
 * in ticks — the number a stylesheet turns into a transform (`--picker-offset` in the
 * reference's markup).
 *
 * A ring of fewer ticks than fit shows each tick once, at its nearest position: two
 * elements for one value would be two DOM nodes claiming one identity. Rejected
 * alternative: emitting the duplicates and letting the renderer de-duplicate, which
 * every renderer then has to remember to do.
 * @experimental
 */
export function pickerTicks(input: PickerTicksInput): PickerTicks {
  const count = ticksOf(input.count);
  const position = positionOf(input.position);
  if (count === 0) {
    return { position, ticks: [] };
  }
  const radius = radiusOf(input);
  const wrap = input.wrap === true;
  const centre = Math.round(position);
  const seen = new Map<number, number>();
  for (let distance = -radius; distance <= radius; distance += 1) {
    const candidate = centre + distance;
    const index = wrap ? wrapInto(candidate, count) : candidate;
    if (index < 0 || index >= count) {
      continue;
    }
    const offset = candidate - position;
    const previous = seen.get(index);
    if (previous === undefined || Math.abs(offset) < Math.abs(previous)) {
      seen.set(index, offset);
    }
  }
  const ticks: PickerTick[] = [...seen.entries()]
    .map(([index, offset]) => ({ index, offset }))
    .sort((left, right) => left.offset - right.offset);
  return { position, ticks };
}
