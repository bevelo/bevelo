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
//
// Internal module: not a public subpath.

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

/** Reads `H:MM` or `HH:MM[:SS]` text as a time, clamping each field; anything else is undefined. */
export function parseTimeText(text: string): TimeValue | undefined {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/u.exec(text.trim());
  if (!match) {
    return undefined;
  }
  return {
    hour: Math.min(23, Math.max(0, Number(match[1]))),
    minute: Math.min(59, Math.max(0, Number(match[2]))),
  };
}

/** A time as `HH:MM`, or `HH:MM:00` when the form wants seconds; empty when there is none. */
export function timeValueText(value: TimeValue | undefined, withSeconds = false): string {
  if (value === undefined) {
    return "";
  }
  const text = `${String(value.hour).padStart(2, "0")}:${String(value.minute).padStart(2, "0")}`;
  return withSeconds ? `${text}:00` : text;
}

