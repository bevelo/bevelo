// Fractional-index keys for appending to a canvas, as a pure function.
//
// An element's `order` is a string the engine compares as a plain string (types.ts). A host
// that only ever appends needs one operation: the key that sorts after the last one it wrote.
// This is that operation, and nothing else. Inserting between two keys (z-order changes) needs
// the full fractional index, which belongs to a document that has a block tree; this package
// has none, so `orderAfter` only ever adds to the end.
//
// The alphabet is 62 digits in ASCII order, so the string comparison and the digit order agree:
// `"0" < "1" < … < "9" < "A" < … < "Z" < "a" < … < "z"`. Every key a host gets back from
// `orderAfter` therefore sorts strictly after the one it was given, whichever length they are.
//
// @experimental — follows the element shape it keys; the append rule may gain a sibling later.

const ORDER_DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/**
 * The order key that sorts after `after`, or the first key when `after` is `undefined`.
 *
 * Each call advances the last digit. When the last digit is already the highest, the key grows
 * by one lowest digit: `"z"` becomes `"z0"`, which sorts after `"z"` because a proper prefix
 * sorts first. The next 62 appends advance that new digit rather than growing again.
 */
export function orderAfter(after: string | undefined): string {
  // The first key starts at the *lowest* digit, so 62 appends fit in one character before the
  // length has to grow. Starting in the middle would spend half the alphabet on nothing.
  if (after === undefined) return ORDER_DIGITS.charAt(0);
  const top = ORDER_DIGITS.length - 1;
  const last = ORDER_DIGITS.indexOf(after.charAt(after.length - 1));
  if (last >= 0 && last < top) return after.slice(0, -1) + ORDER_DIGITS.charAt(last + 1);
  // The last digit is already the highest, so the key grows: one lowest digit after the prefix.
  return after + ORDER_DIGITS.charAt(0);
}
