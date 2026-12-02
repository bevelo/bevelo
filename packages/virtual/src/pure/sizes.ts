// Internal size arithmetic shared by the range math, the measurement index and
// the DOM layer. One definition of "a valid size" keeps the pure modules and the
// binding from disagreeing about a NaN measurement or a negative estimate; such a
// disagreement surfaces as a gap or a jump in the list, never as an error.
//
// @stable — follows semver.

/**
 * A size is valid when it is a finite, non-negative number of pixels. Zero is
 * valid: a collapsed row or a display:none item really does occupy no space.
 */
export function isSize(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

/**
 * Coerces an invalid estimate to zero. A broken estimate may make the window
 * wrong, but it must never make the prefix sums NaN — every later binary search
 * would then miss.
 */
export function sanitizeSize(value: number): number {
  return isSize(value) ? value : 0;
}

/**
 * Counts are whole and non-negative. NaN, negatives and fractions are all
 * clamped rather than thrown on, because they arrive from data (a filtered array
 * length that changed mid-frame) and the cost of clamping is one blank frame,
 * while a throw inside a scroll handler takes the list down.
 */
export function normalizeCount(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

/**
 * Scroll offsets and viewport sizes: negative and NaN become zero, Infinity is
 * kept so "scrolled past the end" can be clamped against the real maximum by
 * the caller that knows it.
 */
export function normalizeLength(value: number): number {
  if (Number.isNaN(value) || value < 0) return 0;
  return value;
}

/** Clamps an index into `[0, count - 1]`; a non-finite index becomes an edge. */
export function clampIndex(value: number, count: number): number {
  if (count <= 0) return 0;
  if (Number.isNaN(value) || value <= 0) return 0;
  if (value === Infinity) return count - 1;
  if (value === -Infinity) return 0;
  return Math.min(Math.floor(value), count - 1);
}

/**
 * Overscan is a whole number of extra items on each side. The default lives in
 * the caller so the runtime default and the TypeScript type are one fact; a
 * non-finite or negative value degrades to no overscan instead of throwing.
 */
export function normalizeOverscan(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}
