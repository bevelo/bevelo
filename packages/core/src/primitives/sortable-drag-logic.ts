// The pure pieces the strict sortables share around @bevelo/dnd's drag reducer: a press that
// waits for its activation distance or hold time, the modifier chain that constrains a pointer
// drag, and the zones the reducer hit-tests, built from rects the adapter measured.
//
// Internal module: not a public subpath.

import type { Axis, Point, Rect, Size } from "@bevelo/runtime/geometry";
import { trackFromRects } from "@bevelo/runtime/geometry";
import type { ListZone } from "@bevelo/dnd/state";

/** A pointer press that has not become a drag yet. */
export interface DragPress {
  readonly id: string;
  readonly pointerId: number;
  readonly origin: Point;
  readonly at: number;
}

/** When a press becomes a drag: enough travel, or a hold that stayed within its tolerance. */
export interface ActivationRule {
  readonly distance: number;
  readonly delayMs: number;
  readonly tolerance?: number;
}

/**
 * What one pointer sample does to a waiting press. A hold activates even without travel, so the
 * adapter ticks a sample at the held point once the delay has passed. While a hold is pending,
 * drifting past the tolerance abandons the press: that gesture is a scroll, not a drag.
 */
export function pressAnswer(
  press: DragPress,
  point: Point,
  at: number,
  rule: ActivationRule,
): "wait" | "activate" | "abandon" {
  const distance = Math.hypot(point.x - press.origin.x, point.y - press.origin.y);
  const held = rule.delayMs > 0 && at - press.at >= rule.delayMs;
  if (rule.delayMs > 0 && rule.tolerance !== undefined && !held && distance > rule.tolerance) return "abandon";
  return held || distance >= rule.distance ? "activate" : "wait";
}

/**
 * What a modifier sees. `point` is the proposed top-left of the dragged rect, `delta` its
 * travel from the drag's origin, `rect` the rect at `point`, `viewport` the adapter's
 * measurement. `bounds` is passed through for custom modifiers.
 */
export interface ModifierState {
  readonly point: Point;
  readonly delta: Point;
  readonly rect: Rect;
  readonly viewport: Size;
  readonly bounds?: Rect;
}

/** A pure transform of a proposed drag position; it returns where the rect should sit. */
export type Modifier = (state: ModifierState) => Point;

/**
 * The travel a pointer drag is allowed after the chain, each modifier folding the previous
 * one's answer. `delta` is recomputed from the origin at every step, so a second lock in the
 * chain still freezes at the origin.
 */
export function modifiedDelta(modifiers: readonly Modifier[], origin: Rect, raw: Point, viewport: Size): Point {
  if (modifiers.length === 0) return raw;
  let point: Point = { x: origin.x + raw.x, y: origin.y + raw.y };
  for (const modifier of modifiers) {
    const rect = { x: point.x, y: point.y, width: origin.width, height: origin.height };
    point = modifier({ point, delta: { x: point.x - origin.x, y: point.y - origin.y }, rect, viewport });
  }
  return { x: point.x - origin.x, y: point.y - origin.y };
}

const FAR = 1e9;

/**
 * A list zone over measured rows, in `order` (keys without a rect are skipped). Offsets count
 * from `origin`, the top-left of the rows unless given, so a scroll moves the origin and
 * leaves the track alone. Without a `frame` the zone spans the rows across its axis and is
 * endless along it: a sortable with one zone has nowhere else to drop, and the cross span is
 * what sizes the dragged slot.
 */
export function measuredZone(input: {
  readonly id: string;
  readonly axis: Axis;
  readonly rows: readonly { readonly id: string; readonly rect: Rect }[];
  readonly order: readonly string[];
  readonly frame?: Rect;
  readonly origin?: Point;
  readonly version: number;
}): ListZone {
  const rects = new Map(input.rows.map((row) => [row.id, row.rect]));
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const { rect } of input.rows) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  const bounded = Number.isFinite(left) && Number.isFinite(top);
  const at = input.origin ?? (bounded ? { x: left, y: top } : { x: 0, y: 0 });
  const frame = input.frame ?? (input.axis === "y"
    ? { x: bounded ? left : 0, y: -FAR, width: bounded ? right - left : 0, height: 2 * FAR }
    : { x: -FAR, y: bounded ? top : 0, width: 2 * FAR, height: bounded ? bottom - top : 0 });
  const track = trackFromRects(
    input.order,
    (key) => {
      const rect = rects.get(key);
      return rect === undefined ? undefined : { x: rect.x - at.x, y: rect.y - at.y, width: rect.width, height: rect.height };
    },
    input.axis,
    input.version,
  );
  return { kind: "list", id: input.id, axis: input.axis, frame, origin: at, track };
}

/** The keys of `track` order that are not carried: the rows a gap index counts. */
export function rowKeys(zone: ListZone, carried: ReadonlySet<string>): string[] {
  const keys: string[] = [];
  for (let index = 0; index < zone.track.count; index += 1) {
    const key = zone.track.keyAt(index);
    if (!carried.has(key)) keys.push(key);
  }
  return keys;
}

/** `ids` with `block` taken out and put back before `before`, or after `after`, or at the end. */
export function placeBlock(
  ids: readonly string[],
  block: readonly string[],
  anchor: { readonly before?: string; readonly after?: string },
): string[] {
  const moving = new Set(block);
  const rest = ids.filter((id) => !moving.has(id));
  const kept = ids.filter((id) => moving.has(id));
  let at = rest.length;
  if (anchor.before !== undefined) {
    const index = rest.indexOf(anchor.before);
    if (index >= 0) at = index;
  } else if (anchor.after !== undefined) {
    const index = rest.indexOf(anchor.after);
    if (index >= 0) at = index + 1;
  }
  return [...rest.slice(0, at), ...kept, ...rest.slice(at)];
}

/**
 * The axis rows run along, from the spread of their centres; with no spread, the box's longer
 * side. A column of cards is vertical whatever its width.
 */
export function axisOfRows(rows: readonly { readonly rect: Rect }[], box: Rect): "vertical" | "horizontal" {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const { rect } of rows) {
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  if (minX !== Number.POSITIVE_INFINITY) {
    if (maxY - minY > maxX - minX) return "vertical";
    if (maxX - minX > maxY - minY) return "horizontal";
  }
  return Math.abs(box.height) >= Math.abs(box.width) ? "vertical" : "horizontal";
}
