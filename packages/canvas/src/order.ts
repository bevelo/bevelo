// Fractional-index keys, as pure functions.
//
// An element's `order` is a string the engine compares as a plain string (types.ts). Two operations
// cover every z-order change: the key after a key (`orderAfter`, for appending) and a key strictly
// between two keys (`orderBetween`, for moving an element forward, backward, to the front or to the
// back without rewriting any other element).
//
// The alphabet is 62 digits in ASCII order, so the string comparison and the digit order agree:
// `"0" < "1" < … < "9" < "A" < … < "Z" < "a" < … < "z"`.
//
// No key this module returns ends in the lowest digit "0". A key `k` and `k + "0"` have no string
// strictly between them, so a trailing "0" would leave an element that nothing can be inserted in
// front of. Keys written before this rule (an older `orderAfter` grew "z" to "z0") are still read
// correctly; `orderBetween` throws for the one pair it cannot split, `k` and `k + "0…0"`.
//
// @experimental — follows the element shape it keys; may change in any minor release.

const ORDER_DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const TOP = ORDER_DIGITS.length - 1;

function digit(key: string, index: number): number {
  return index < key.length ? ORDER_DIGITS.indexOf(key.charAt(index)) : 0;
}

/**
 * The order key that sorts after `after`, or the first key when `after` is `undefined`.
 *
 * Each call advances the last digit. When the last digit is already the highest, the key grows by
 * one digit: `"z"` becomes `"z1"`, which sorts after `"z"` because a proper prefix sorts first, and
 * leaves `"z0…"` free for an insert between the two.
 */
export function orderAfter(after: string | undefined): string {
  // The first key starts at the lowest digit that is not "0": a key may not end in "0".
  if (after === undefined) return ORDER_DIGITS.charAt(1);
  const last = ORDER_DIGITS.indexOf(after.charAt(after.length - 1));
  if (last >= 0 && last < TOP) return after.slice(0, -1) + ORDER_DIGITS.charAt(last + 1);
  return after + ORDER_DIGITS.charAt(1);
}

/** The key that sorts before `before`, or the first key when `before` is `undefined`. */
export function orderBefore(before: string | undefined): string {
  return orderBetween(undefined, before);
}

function assertValidKey(key: string): void {
  for (let index = 0; index < key.length; index += 1) {
    if (ORDER_DIGITS.indexOf(key.charAt(index)) === -1) {
      throw new Error(`orderBetween: invalid order key "${key}"`);
    }
  }
}

/**
 * A key strictly between `low` and `high`. `undefined` means "no bound" on that side.
 *
 * Throws when `low >= high`, and for the one pair that has no key between them, `k` and `k`
 * followed only by "0" digits, which only keys from before the no-trailing-"0" rule can form.
 */
export function orderBetween(low: string | undefined, high: string | undefined): string {
  const a = low ?? "";
  assertValidKey(a);
  if (high !== undefined) assertValidKey(high);
  if (high !== undefined && !(a < high)) {
    throw new Error(`orderBetween: "${a}" does not sort before "${high}"`);
  }
  const key = midpoint(a, high);
  if (!(key > a) || (high !== undefined && !(key < high))) {
    throw new Error(`orderBetween: no key between "${a}" and "${high ?? ""}"`);
  }
  return key;
}

/** The midpoint of two digit strings, `a < b`, with `b === undefined` meaning past every key. */
function midpoint(a: string, b: string | undefined): string {
  if (b !== undefined) {
    // A shared prefix (reading `a` as padded with "0") is kept, and the rest is split.
    let n = 0;
    while (n < b.length && digit(a, n) === digit(b, n)) n += 1;
    if (n >= b.length) throw new Error(`orderBetween: no key between "${a}" and "${b}"`);
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const low = a.length > 0 ? digit(a, 0) : 0;
  const high = b !== undefined ? digit(b, 0) : TOP + 1;
  if (high - low > 1) {
    const middle = ORDER_DIGITS.charAt(Math.round((low + high) / 2));
    return middle;
  }
  // Consecutive first digits: keep `a`'s first digit and split the rest of `a` against "past every key".
  if (b !== undefined && b.length > 1) return b.slice(0, 1);
  return ORDER_DIGITS.charAt(low) + midpoint(a.slice(1), undefined);
}

/**
 * The paint order of two elements: by `order`, then by `id` when the keys are equal.
 *
 * Two replicas that append at the same time both compute `orderAfter` of the same last key, so
 * equal keys are normal, not an error. Breaking the tie by id gives every replica the same stack,
 * the same paint and the same hit test, whatever order the elements arrived in.
 */
export function compareOrder(
  left: { readonly id: string; readonly order: string },
  right: { readonly id: string; readonly order: string },
): number {
  if (left.order !== right.order) return left.order < right.order ? -1 : 1;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}
