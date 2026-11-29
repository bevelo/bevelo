// The pure logic of the `date-input` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import { compare, formatISODate } from "@ui-kit/date";
import type { CivilDate } from "@ui-kit/date";

// A date field: a text input that speaks ISO dates, plus a picker affordance.
//
// Two decisions shape this component. First, typing is raw until the field is
// committed (blur or Enter): a partial date must stay editable instead of being
// normalised under the caret, so the text lives in a signal and only a commit
// parses it. Second, the panel is not here. A date field that owned a calendar
// would be a picker; this component reports "the user asked for one" through
// `onOpenPicker` and leaves the panel, the month and the overlay to the picker.
//
// The picker button is named from the field ("Choose date, Start date") because
// several date fields on one page would otherwise all announce the same "Choose
// date"; `pickerLabel` overrides it for a host with its own wording.
//
// Dates are never read from the clock and never parsed by hand: `parseDate`
// from @ui-kit/date does the locale-aware work and `formatISODate` is the form
// a committed value takes.
//
// @stable — follows semver.


/** The text a date field shows for a value; empty when there is none. */
export function dateFieldText(date: CivilDate | undefined): string {
  return date === undefined ? "" : formatISODate(date);
}

/** Whether a date is inside the optional bounds. */
export function isDateInRange(date: CivilDate, min?: CivilDate, max?: CivilDate): boolean {
  if (min !== undefined && compare(date, min) < 0) {
    return false;
  }
  if (max !== undefined && compare(date, max) > 0) {
    return false;
  }
  return true;
}

/** The nearest date inside the bounds, as a copy so the caller cannot mutate the
 * bound the host passed. */
export function clampDateToRange(
  date: CivilDate,
  min?: CivilDate,
  max?: CivilDate,
): CivilDate {
  if (min !== undefined && compare(date, min) < 0) {
    return { ...min };
  }
  if (max !== undefined && compare(date, max) > 0) {
    return { ...max };
  }
  return { ...date };
}

function sameDate(a: CivilDate | undefined, b: CivilDate | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

