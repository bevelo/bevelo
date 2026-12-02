// What the rest of the kit may import from the selection domain. One file, so a
// consumer reads one list and the domain can grow files without an import
// changing.
//
// @stable

export {
  invertSelection,
  rangeSelection,
  sameKeys,
  toggleAll,
  toggledSelection,
} from "./range";
export type { RangeAnchor, RangeOptions } from "./range";
export { idsInMarquee, rectContains, rectsTouch, selectionRect } from "./marquee";
export type {
  MarqueeItem,
  MarqueeMode,
  MarqueeOptions,
  MarqueePoint,
  SelectionRect,
} from "./marquee";
export { reconcileSelection, selectionDiff } from "./reconcile";
export type {
  OutsideSelection,
  ReconcileOptions,
  ReconciledSelection,
} from "./reconcile";
export { lineRangeAt, tokenAt, tokenSpans, tokensInSpan, wordRangeAt } from "./text-range";
export type { TextSpan, TextToken, TextTokenKind, TokenSpan } from "./text-range";
