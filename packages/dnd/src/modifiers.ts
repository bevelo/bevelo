// Modifiers are the last pure layer between a sensor and the collision strategies:
// a drag event says "move the pointer by (dx, dy)", a modifier says "the item may not
// go there, put it here instead". Keeping them as rect transforms — rather than as
// dnd-kit-style hooks wired into a React context — is what lets a restricted drag be
// tested as plain values, exactly like the sensors and the session.
//
// The chain is *not* a constraint solver. Each modifier only sees the state the
// previous one returned, so a snap followed by a restriction and a restriction
// followed by a snap are deliberately different drags (see applyModifiers); a caller
// chooses an order and gets it, and a test pins the difference.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Point, Rect, Size } from "./geometry";
import type { DragEvent, SensorReducer } from "./sensors";

/**
 * Everything a modifier may look at.
 *
 * point is the proposed top-left corner of the dragged rect and rect is that same
 * rect, sized. delta is how far the drag has been translated from where it started,
 * so a modifier can recover the drag's origin as point - delta without the origin
 * being carried separately. viewport is the caller's measurement (this module never
 * reads the DOM); bounds is the drag's container when the caller has one, offered to
 * custom modifiers — the built-ins that need a region take it as an argument instead,
 * so a chain cannot be silently re-scoped by a state field.
 */
export interface ModifierState {
  /** The proposed position of the dragged rect (its top-left corner). */
  readonly point: Point;
  /** Translation from the drag's origin to point. */
  readonly delta: Point;
  /** The dragged rect at the proposed position: point plus its measured size. */
  readonly rect: Rect;
  /** The area the drag runs in; the only geometry that is not the item's own. */
  readonly viewport: Size;
  /** Optional container the caller measures, for custom modifiers. */
  readonly bounds?: Rect;
}

/**
 * A pure transform of a proposed drag position.
 *
 * Returns the position the item should occupy. It receives no "previous" value to
 * compare against: the position it computes from is state.point, which is already the
 * previous modifier's answer, so the chain is a fold rather than a list of vetoes.
 */
export type Modifier = (state: ModifierState) => Point;

const ORIGIN: Point = { x: 0, y: 0 };

/**
 * Builds the state one step of a chain receives.
 *
 * delta is recomputed from the origin on every step so the invariant
 * "point - delta === drag origin" survives a modifier that moved the point: without
 * that, a second axisLock in a chain would freeze at the position the first one left
 * rather than at the drag's origin.
 */
function stepState(state: ModifierState, point: Point, rect: Rect): ModifierState {
  const origin = { x: state.point.x - state.delta.x, y: state.point.y - state.delta.y };
  const delta = { x: point.x - origin.x, y: point.y - origin.y };
  const next: ModifierState = { point, delta, rect, viewport: state.viewport };
  if (state.bounds === undefined) return next;
  return { ...next, bounds: state.bounds };
}

/**
 * Applies a chain in order, each modifier receiving the previous result.
 *
 * An empty chain returns the proposed point unchanged, which is the identity an
 * unmodified drag relies on. Order is the caller's contract: snap-then-restrict can
 * land outside the window (the restriction runs last and wins), restrict-then-snap
 * can snap back outside (the restriction ran first and is no longer true). Both are
 * legitimate drags, so neither is corrected here.
 */
export function applyModifiers(modifiers: readonly Modifier[], state: ModifierState): Point {
  let point: Point = { x: state.point.x, y: state.point.y };
  let rect: Rect = state.rect;
  for (const modifier of modifiers) {
    const result = modifier(stepState(state, point, rect));
    // A modifier is data, not a contract enforcer: a NaN or a missing number is
    // propagated so the caller sees the broken measurement, exactly like geometry.
    point = { x: result.x, y: result.y };
    rect = { x: point.x, y: point.y, width: rect.width, height: rect.height };
  }
  return point;
}

/** Clamps one coordinate to an interval; an interval that cannot contain it pins to its start. */
function clamp(value: number, min: number, max: number): number {
  // The "max < min" case is a rect larger than its allowed box (or an inverted
  // viewport): pinning to the start keeps the top-left visible instead of letting
  // Math.min pick the far edge, which would hide the item's beginning.
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

/** The position that puts rect inside box, normalising an inverted box like geometry does. */
function clampRectInto(rect: Rect, box: Rect): Point {
  const left = Math.min(box.x, box.x + box.width);
  const right = Math.max(box.x, box.x + box.width);
  const top = Math.min(box.y, box.y + box.height);
  const bottom = Math.max(box.y, box.y + box.height);
  return {
    x: clamp(rect.x, left, right - rect.width),
    y: clamp(rect.y, top, bottom - rect.height),
  };
}

/**
 * Keeps the dragged rect inside the viewport, inset by padding.
 *
 * The viewport comes from state, so this works in a jsdom-less test and inside an
 * iframe alike. Padding is applied on all four sides; a negative padding widens the
 * allowed area (the drag may overhang the window by that much), and a rect larger
 * than the allowed area is pinned to the inset top-left rather than pushed off the
 * far edge.
 */
export function restrictToWindow(padding = 0): Modifier {
  return (state) => {
    const box: Rect = {
      x: padding,
      y: padding,
      width: state.viewport.width - padding * 2,
      height: state.viewport.height - padding * 2,
    };
    return clampRectInto(state.rect, box);
  };
}

/**
 * Keeps the dragged rect inside a caller-measured region — a list, a panel, a
 * drop zone. Unlike restrictToWindow this ignores the viewport, so a drag can be
 * confined to a scrolled container whose screen position changed since the drag
 * started (the caller re-measures and passes the fresh rect into the closure).
 */
export function restrictTo(bounds: Rect): Modifier {
  return (state) => clampRectInto(state.rect, bounds);
}

/** One axis of a grid; a step that cannot be a grid (0, negative, NaN, Infinity) means "no grid". */
function snapAxis(value: number, step: number): number {
  // An unusable step must not turn a drag into NaN. A caller passing a computed grid
  // size can produce 0 or Infinity from a zero measurement; treating that as "off"
  // keeps the item draggable instead of frozen at NaN.
  if (!Number.isFinite(step) || step <= 0) return value;
  // Math.round rounds .5 towards +Infinity (25 with a 10 grid goes to 30, -25 to
  // -20), which is documented and tested because the direction of the tie is the
  // one thing a caller can notice about a grid and an asymmetric tie would make a
  // drag feel like it drifts.
  return Math.round(value / step) * step;
}

/**
 * Rounds the proposed position to the nearest grid multiple.
 *
 * The grid can be one step for both axes or a different step per axis. Rounding
 * happens on the position, not on the delta: a drag that starts off-grid snaps to
 * the grid the moment it moves, rather than staying at its original fractional
 * offset forever.
 */
export function snapToGrid(grid: number | Point): Modifier {
  const stepX = typeof grid === "number" ? grid : grid.x;
  const stepY = typeof grid === "number" ? grid : grid.y;
  return (state) => ({
    x: snapAxis(state.point.x, stepX),
    y: snapAxis(state.point.y, stepY),
  });
}

/**
 * Freezes one axis: the named axis keeps the drag's origin coordinate and the other
 * one is free. "none" is the identity, so a chain can carry a user setting without
 * branching.
 *
 * axisLock("x") is the horizontal lock (x does not move, y does) — the name is the
 * axis that is frozen, not the axis that is allowed, because "lock" reads as a
 * constraint on its argument and the alternative naming produced reversed chains in
 * review.
 */
export function axisLock(axis: "x" | "y" | "none"): Modifier {
  return (state) => {
    switch (axis) {
      case "x":
        return { x: state.point.x - state.delta.x, y: state.point.y };
      case "y":
        return { x: state.point.x, y: state.point.y - state.delta.y };
      case "none":
        return { x: state.point.x, y: state.point.y };
    }
  };
}

/**
 * The measured context a modifier chain needs, refreshed by the binding.
 *
 * rect is the rect the drag's translation applies to — the draggable's own box, which
 * does not move in the DOM while a preview follows the pointer. viewport and bounds
 * may change between moves (a scroll, a rotate, a panel resize), which is why this is
 * a function rather than a value captured when the drag starts.
 */
export interface ModifierFrame {
  /** The draggable's rect at the drag's origin. */
  readonly rect: Rect;
  /** The area the drag runs in. */
  readonly viewport: Size;
  /** Optional container, passed through to custom modifiers. */
  readonly bounds?: Rect;
}

/**
 * What withModifiers wraps: the reducer plus the measurement it cannot do itself.
 *
 * A sensor is deliberately geometry-free (a pointer move is a delta, nothing more),
 * so a modifier chain needs the binding to supply the frame. Keeping the two in one
 * object makes it impossible to wrap a sensor and forget the measurement, and means
 * withModifiers still takes the two arguments the spec promises.
 */
export interface ModifierSensorSet<S, Event> {
  /** The device transducer to wrap. */
  readonly sensor: SensorReducer<S, Event>;
  /** Called once per dispatch that carries a move; must not read the DOM. */
  readonly measure: () => ModifierFrame;
}

/**
 * Wraps a sensor so the modifier chain runs before the session resolves the drop
 * target.
 *
 * The session resolves "over" from the delta it is given, and a sensor only knows
 * the raw pointer movement. The wrapper therefore keeps the authoritative position:
 * it accumulates the raw translation, proposes base + translation, folds that through
 * the chain and emits the *constrained* delta — so collision, the sortable order and
 * a dragged preview all agree on where the item actually is, without the session
 * learning that modifiers exist.
 *
 * The origin rect is read once per drag (on the first move), not every move: a
 * re-measure that already includes the drag's own translation would otherwise be
 * counted twice. viewport and bounds are read every move, because those are the
 * inputs that legitimately change mid-drag.
 */
export function withModifiers<S, Event>(
  sensors: ModifierSensorSet<S, Event>,
  modifiers: readonly Modifier[],
): SensorReducer<S, Event> {
  const { sensor, measure } = sensors;
  let originRect: Rect | undefined;
  let rawDelta: Point = ORIGIN;
  let constrained: Point | undefined;

  // A drag's bookkeeping must not survive into the next drag: after a drop the next
  // gesture starts from its own origin, or the item would jump by the last drag's
  // distance. A start/cancel/drop/settle is the only evidence the sensor has a new
  // drag, and an external session.cancel() resets the sensor itself, so the next
  // event is a start again.
  const reset = (): void => {
    originRect = undefined;
    rawDelta = ORIGIN;
    constrained = undefined;
  };

  const transformMove = (by: Point, pointer?: Point): DragEvent => {
    const frame = measure();
    originRect ??= frame.rect;
    const base = originRect;
    rawDelta = { x: rawDelta.x + by.x, y: rawDelta.y + by.y };
    const proposed = { x: base.x + rawDelta.x, y: base.y + rawDelta.y };
    const rect: Rect = { x: proposed.x, y: proposed.y, width: base.width, height: base.height };
    const state: ModifierState =
      frame.bounds === undefined
        ? { point: proposed, delta: rawDelta, rect, viewport: frame.viewport }
        : { point: proposed, delta: rawDelta, rect, viewport: frame.viewport, bounds: frame.bounds };
    const next = applyModifiers(modifiers, state);
    // The emitted delta is relative to the last constrained position, which is what
    // the session accumulates. The first move is relative to the origin, matching the
    // session's "delta is measured from the activation point" rule.
    const from = constrained ?? { x: base.x, y: base.y };
    constrained = next;
    return pointer === undefined
      ? { type: "move", by: { x: next.x - from.x, y: next.y - from.y } }
      : { type: "move", by: { x: next.x - from.x, y: next.y - from.y }, pointer };
  };

  return (state, event) => {
    const result = sensor(state, event);
    const emitted = result.emit;
    if (emitted === undefined || emitted.length === 0) return result;

    const dragEvents: DragEvent[] = [];
    for (const dragEvent of emitted) {
      switch (dragEvent.type) {
        case "start":
          reset();
          dragEvents.push(dragEvent);
          break;
        case "move":
          dragEvents.push(transformMove(dragEvent.by, dragEvent.pointer));
          break;
        case "cancel":
        case "drop":
        case "settle":
          reset();
          dragEvents.push(dragEvent);
          break;
        case "activate":
          // Activation carries no position; the chain starts at the first move, so a
          // press that never becomes a drag never measures or modifies anything.
          dragEvents.push(dragEvent);
          break;
      }
    }
    return { state: result.state, emit: dragEvents };
  };
}
