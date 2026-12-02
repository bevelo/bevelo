// The pure logic of the `time-input` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

// Two spinbuttons for a wall-clock time, or one text field that spells it.
//
// The component owns the *text* in its fields, not the time: "0" in the hour
// spinbutton is a half-typed "09", and snapping it to "00" under the caret is
// how time inputs get their reputation. A value is reported only when both
// fields parse, and blur settles whatever was typed. Sixty minutes and
// twenty-four hours wrap while stepping, because a time of day is a circle.
//
// A time has no date, so there is no clock here either: nothing is initialised
// from Date, and an absent value renders as two empty spinbuttons.


/** A wall-clock time of day. */
export type TimeValue = {
  hour: number;
  minute: number;
};

/** The minute increments the spinbuttons step through. */
export const MINUTE_STEPS = [1, 5, 15] as const;


/** The number a 12-hour clock shows for an hour. */
export function displayHour(hour: number, hour12: boolean): number {
  if (!hour12) {
    return hour;
  }
  return ((hour + 11) % 12) + 1;
}

/** Wraps an integer into 0..modulus-1, including negatives. */

/** A whole number 0..max, or undefined for anything else. */



/** Parses the single field's "H:MM" text, with an optional AM/PM suffix. */

/** The identity of a value for "did the host change it" checks. The hour cycle is
 * part of it because a presentation-only change still rewrites the fields. */


/** The text one field shows for the whole value. */

