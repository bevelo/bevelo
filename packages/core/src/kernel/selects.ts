// Per-part selection comparison: skips notifications for repetitions whose
// selected slice did not change.
//
// @stable — follows semver.

/** Compare two selector tuples element-by-element using `Object.is`. */
export function sameSelects(
  previous: readonly unknown[] | undefined,
  next: readonly unknown[] | undefined,
): boolean {
  if (previous === next) {
    return true;
  }
  if (previous === undefined || next === undefined || previous.length !== next.length) {
    return false;
  }
  for (let index = 0; index < previous.length; index += 1) {
    if (!Object.is(previous[index], next[index])) {
      return false;
    }
  }
  return true;
}
