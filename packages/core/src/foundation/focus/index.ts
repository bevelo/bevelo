// What the rest of the kit may import from the focus domain. One file, so a
// consumer reads one list and the domain can grow files without an import
// changing; nothing inside the domain imports this file, so a bundle never pays
// for the surface it does not use.
//
// @stable

export { FOCUS_OUTSIDE, focusWithinMessage, nextFocusWithin } from "./announce";
export type { FocusWithinEvent, FocusWithinState } from "./announce";
export {
  focusableKeys,
  isFocusable,
  isTabbable,
  nextTabbable,
  tabbableKeys,
} from "./candidates";
export type { FocusCandidate, NextTabbableOptions } from "./candidates";
export { bindFocusWithin, readFocusCandidates } from "./dom";
export type { FocusWithinOptions, ReadFocusOptions } from "./dom";
export { modalityAfter, showsFocusRing, trackInputModality } from "./focus-visible";
export type { FocusRingPolicy, FocusRingTarget, InputModality, InputModalityTracker, ModalityEvent } from "./focus-visible";
export { fieldKeepsKey, stepForKey } from "./keys";
export type { CaretField, FocusOrientation, FocusStep } from "./keys";
export { focusMemory, restoreTarget } from "./restoration";
export { spatialNearest } from "./spatial";
export type { SpatialCandidate, SpatialDirection } from "./spatial";
export type { FocusMemory, RestoreDecision, RestoreInputs } from "./restoration";
export {
  moveIndex,
  rovingStop,
  rovingTabIndex,
  rovingTarget,
} from "./roving";
export type { RovingItem, RovingTargetOptions } from "./roving";
export { trapTab } from "./trap";
export type { TrapDecision, TrapTab } from "./trap";
