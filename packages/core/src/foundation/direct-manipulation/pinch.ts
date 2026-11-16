// Two fingers on a surface: scale, rotation and translation, all at once. A
// pinch is the only common gesture that changes three things at a time, and the
// parts that are easy to get wrong are the pivot (the fingers' midpoint, not the
// element's centre) and what happens when one finger lifts.
//
// The maths is per-frame and pure: a start pair, a current pair, and the change
// between them. The reference kit measures a pinch only once, when the first
// finger lifts, because its gesture recogniser is built to answer "was that a
// pinch, and how far" for a settled gesture. A canvas that follows the fingers
// needs the continuous answer, which is this module; the two do not conflict and
// the component binds the recogniser's verdict to this module's per-frame value.
//
// The one-finger case is deliberately *not* folded into the pinch result. When a
// finger lifts, the midpoint has already moved by half of what the lifted finger
// did, and a result that kept panning by the remaining finger's travel from the
// start of the gesture would count that movement twice — a visible jump. So a lift
// is reported as a transition (a pan anchored at the finger's current position),
// and the caller rebases there.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { IDENTITY_TRANSFORM, composeTransforms, transformAbout } from "./transform";
import type { Transform } from "./transform";
import { angleOf, shortestDelta } from "./rotate";
import type { Point } from "./geometry";

/** One finger, or mouse button, on the surface. */
export interface Contact {
  /** The pointer id the platform gave it; the identity that survives a frame. */
  readonly id: number;
  /** Horizontal position in the surface's own space. */
  readonly x: number;
  /** Vertical position in the surface's own space. */
  readonly y: number;
}

/**
 * The two contacts a pinch is measured between, ordered by pointer id.
 *
 * Ordered by id, never by the order a host happens to list its pointers: a list
 * that swaps between frames reads as a 180° turn, which is the classic
 * pinch-to-rotate flicker. The lower id is the first finger down in practice,
 * which also makes an accidental third finger the one that is ignored.
 */
export interface ContactPair {
  readonly first: Contact;
  readonly second: Contact;
}

/** What a pinch changed, in the surface's own units. */
export interface Pinch {
  /** Current finger distance over the start distance; 1 when there is no scale change. */
  readonly scale: number;
  /** Clockwise turn of the chord between the fingers, in degrees, taking the short way. */
  readonly rotation: number;
  /** The midpoint the scale and rotation turn around: where the fingers started. */
  readonly origin: Point;
  /** How far the midpoint travelled horizontally. */
  readonly x: number;
  /** How far the midpoint travelled vertically. */
  readonly y: number;
}

/**
 * What the fingers are doing now: a pinch, a pan with the one finger left, or
 * nothing at all.
 */
export type PinchGesture =
  | { readonly kind: "pinch"; readonly pair: ContactPair; readonly pinch: Pinch }
  | { readonly kind: "pan"; readonly contact: Contact }
  | { readonly kind: "ended" };

/** Whether a contact is a position a gesture can be measured from. */
function usable(contact: Contact): boolean {
  return Number.isFinite(contact.x) && Number.isFinite(contact.y);
}

/** Halfway between two contacts, which is the point a pinch moves. */
function midpoint(a: Contact, b: Contact): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** The straight-line distance between two contacts. */
function spanBetween(a: Contact, b: Contact): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * The two contacts a pinch is measured between, or undefined when fewer than two
 * fingers are down.
 *
 * Contacts without a usable position are dropped rather than carried: a pointer
 * event with no coordinates cannot be half of a measurement, and letting it
 * through would make every value in the gesture NaN. A repeated pointer id is one
 * finger reported twice, so the second copy is dropped too. A third finger is
 * ignored — re-anchoring on it would make the pinch jump every time a hand rests
 * on a tablet.
 */
export function contactPair(contacts: readonly Contact[]): ContactPair | undefined {
  const seen = new Set<number>();
  const ordered: Contact[] = [];
  for (const contact of contacts) {
    if (!usable(contact) || seen.has(contact.id)) {
      continue;
    }
    seen.add(contact.id);
    ordered.push(contact);
  }
  if (ordered.length < 2) {
    return undefined;
  }
  ordered.sort((a, b) => a.id - b.id);
  // The length check above guarantees both slots; the assertions record that
  // proof for the type checker, which cannot see a length check on a mutable
  // array. A falsifiable guard here would be a branch no test could ever reach.
  return { first: ordered[0]!, second: ordered[1]! };
}

/**
 * The change between two frames of a pinch.
 *
 * The scale is a ratio of finger distances and a start distance of zero has no
 * ratio to report: two fingers on the same pixel have not scaled anything yet, so
 * the honest answer is 1 (no change) rather than Infinity, which would collapse
 * every element in the page to a point. The rotation is the turn of the chord
 * between the fingers, taking the short way; the translation is the midpoint's
 * travel, which is what makes a two-finger drag pan the surface while it zooms.
 *
 * The result is undefined when the two frames are not the same two fingers (a
 * lift or a replacement): a pinch cannot be continued across a change of hand,
 * and pretending it can is what makes the surface jump under a lifted finger.
 */
export function pinchOf(start: ContactPair, current: ContactPair): Pinch | undefined {
  if (
    start.first.id !== current.first.id ||
    start.second.id !== current.second.id ||
    !usable(start.first) ||
    !usable(start.second) ||
    !usable(current.first) ||
    !usable(current.second)
  ) {
    return undefined;
  }
  const startMid = midpoint(start.first, start.second);
  const currentMid = midpoint(current.first, current.second);
  const startSpan = spanBetween(start.first, start.second);
  const currentSpan = spanBetween(current.first, current.second);
  const x = currentMid.x - startMid.x;
  const y = currentMid.y - startMid.y;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return undefined;
  }
  return {
    scale: startSpan > 0 ? currentSpan / startSpan : 1,
    rotation: shortestDelta(
      angleOf(start.first, start.second),
      angleOf(current.first, current.second),
    ),
    origin: startMid,
    x,
    y,
  };
}

/**
 * What the gesture is doing, given the pair it started with and the contacts that
 * are down now.
 *
 * Both fingers still down is a pinch. One finger left is a pan, anchored at that
 * finger's *current* position so the caller can rebase without a jump; no fingers
 * is the end. A finger that was replaced by a different one is not a pan either —
 * that is a new gesture, and the pair no longer matches.
 */
export function pinchGesture(
  start: ContactPair,
  contacts: readonly Contact[],
): PinchGesture {
  const first = contacts.find((contact) => contact.id === start.first.id && usable(contact));
  const second = contacts.find((contact) => contact.id === start.second.id && usable(contact));
  if (first !== undefined && second !== undefined) {
    const pair: ContactPair = { first, second };
    const pinch = pinchOf(start, pair);
    return pinch === undefined ? { kind: "ended" } : { kind: "pinch", pair, pinch };
  }
  if (first !== undefined) {
    return { kind: "pan", contact: first };
  }
  if (second !== undefined) {
    return { kind: "pan", contact: second };
  }
  return { kind: "ended" };
}

/**
 * The transform a pinch means: scale and rotate about the fingers' starting
 * midpoint, then move by how far that midpoint travelled.
 *
 * This is the composition order a user feels — the content under the fingers
 * stays under the fingers — and it is why the pinch carries an origin: applying
 * the same numbers about the element's own centre would slide the content out
 * from under the hand.
 */
export function pinchTransform(pinch: Pinch): Transform {
  if (
    !Number.isFinite(pinch.scale) ||
    !Number.isFinite(pinch.rotation) ||
    !Number.isFinite(pinch.x) ||
    !Number.isFinite(pinch.y) ||
    !Number.isFinite(pinch.origin.x) ||
    !Number.isFinite(pinch.origin.y)
  ) {
    return IDENTITY_TRANSFORM;
  }
  const about = transformAbout(pinch.origin, { scale: pinch.scale, rotate: pinch.rotation });
  const moved: Transform = {
    x: pinch.x,
    y: pinch.y,
    scaleX: 1,
    scaleY: 1,
    rotate: 0,
    skewX: 0,
  };
  return composeTransforms(moved, about);
}
