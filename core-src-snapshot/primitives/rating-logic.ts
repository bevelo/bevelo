// The pure logic of the `rating` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import { clampNumber, roundNumber } from "../foundation/number";

// A rating: a slider over a row of stars.
//
// The ARIA is a slider because the interaction is "one number on a scale":
// arrows step it, Home and End jump to the ends, and assistive technology reads
// "3 of 5" rather than five separate buttons. The stars are the visual and
// pointer surface; they carry tabindex=-1 so the row stays a single tab stop,
// which is the part readOnly and disabled agree on — readOnly keeps the stop,
// disabled removes it. A star can still take focus from a click, and Enter and
// Space then act on that star.
//
// Half stars are a property of the value, not of the widget: "2.5" renders two
// filled stars and one half, and a click on the left half of a star produces
// the half value when allowHalf is on.
//
// The number keys are single-key shortcuts, and they stop at 9 by construction:
// "1".."9" set that many stars (capped at max) and "0" clears. That leaves a
// tenth star unreachable by a digit when max is 10 — a two-digit entry would
// need a typeahead buffer and a reset clock, which this widget deliberately does
// not have. The top of the range is still reachable: End jumps to it and ArrowUp
// steps onto it from 9. A rating with max >= 10 is a keyboard slide, not a
// numeric field.
//
// @stable — follows semver.


export type RatingStarState = "filled" | "empty" | "half";

/** The number of stars; a fractional or non-finite max never renders partial stars. */
export function ratingStarCount(max: number): number {
  if (!Number.isFinite(max)) {
    return 5;
  }
  return clampNumber(Math.floor(max), 1);
}

/** Snaps a raw value into the rating's range, halving it only when allowed. */
export function ratingValue(value: number, max: number, allowHalf: boolean): number {
  const count = ratingStarCount(max);
  if (!Number.isFinite(value)) {
    return 0;
  }
  const clamped = clampNumber(value, 0, count);
  // Half stars are a rounding rule, not a step: round to whole or half units.
  return allowHalf ? roundNumber(clamped * 2, 0) / 2 : roundNumber(clamped, 0);
}

/** The state of one star for the current value. */
export function ratingStarState(
  index: number,
  value: number,
  allowHalf: boolean,
): RatingStarState {
  const filledAt = index + 1;
  if (value >= filledAt) {
    return "filled";
  }
  if (allowHalf && value >= filledAt - 0.5) {
    return "half";
  }
  return "empty";
}

/** The star an "activate" key belongs to when focus is on the slider itself. */
export function ratingStarIndex(value: number, max: number): number {
  const count = ratingStarCount(max);
  return clampNumber(Math.ceil(value) - 1, 0, count - 1);
}

const STAR = "\u2605";

/** The star whose element carries data-index, when the event came from one. */
function starFromTarget(target: EventTarget | null): number | undefined {
  if (!(target instanceof Element)) {
    return undefined;
  }
  const star = target.closest("[data-index]");
  if (!star) {
    return undefined;
  }
  const index = Number(star.getAttribute("data-index"));
  return Number.isInteger(index) && index >= 0 ? index : undefined;
}

