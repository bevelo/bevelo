// Per-part selection comparison: skips notifications for repetitions whose
// selected slice did not change.
//
// @stable

import { shallowEqualArray } from "@bevelo/runtime/equal";

/** Compare two selector tuples element-by-element using `Object.is`. */
export function sameSelects(
  previous: readonly unknown[] | undefined,
  next: readonly unknown[] | undefined,
): boolean {
  return shallowEqualArray(previous, next);
}
