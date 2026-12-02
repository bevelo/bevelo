// The rect vocabulary every drag module shares, re-exported from `@bevelo/runtime/geometry`
// so dnd, virtual and motion measure with one implementation.
//
// @stable — follows semver.

export type { Point, Rect, Size } from "@bevelo/runtime/geometry";
export {
  center,
  clampPoint,
  distanceBetween,
  expandRect,
  intersection,
  intersectionArea,
  rectContains,
  translateRect,
} from "@bevelo/runtime/geometry";
