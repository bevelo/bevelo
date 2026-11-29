// The interaction layer: reusable behaviours as `{state, api, bind,
// dispose}` objects. Each module pairs a DOM-free decision module under
// `foundation/` with the binder that owns its listeners — the same object a
// component binds in mount(), `attach()` reaches through an attachable, and
// a test drives directly.
//
// @experimental — the shape may change in any minor release; it becomes
// @stable when a component ships on it.

export { createSwipeActions, bindSwipeActions, attachedSwipeRow } from "./swipe";
export type {
  SwipeActions,
  SwipeActionsOptions,
  SwipeBindOptions,
} from "./swipe";
export type { SwipeDraft, SwipeOpen, SwipeSide, SwipeState } from "./swipe";
export { createRepeat } from "./repeat";
export type { Repeat, RepeatBindOptions, RepeatOptions } from "./repeat";
export { createMove } from "./move";
export type { Move, MoveBindOptions, MoveOptions } from "./move";
export { createArea } from "./area";
export type { Area, AreaBindOptions, AreaOptions } from "./area";
export { createCellRange } from "./cell-range";
export type {
  CellRangeBehaviour,
  CellRangeBindOptions,
  CellRangeOptions,
} from "./cell-range";
export { createLasso } from "./lasso";
export type { Lasso, LassoBindOptions, LassoOptions } from "./lasso";
export { closestPart, directAttrs, isRtl, queryParts } from "./shared";
