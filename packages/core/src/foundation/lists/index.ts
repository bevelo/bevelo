// The lists foundation's public surface. One module per question — navigation,
// type-ahead, selection, filtering, grouping, windowing, stick-to-bottom, inline
// editing and findable rows — so a component imports only the behaviour it needs
// and each test stays about one decision. This file is what the package re-exports;
// nothing in core imports it, so a component that uses one behaviour does not pay
// for the others.
//
// @stable

export { filterItems, foldSearchText, matchesQuery, matchScore, rankItems } from "./filter";
export type { TextOf } from "./filter";

export { findRows, nextMatch, rowText } from "./findable-rows";
export type { FindableRow } from "./findable-rows";

export { groupItems, sectionItems } from "./grouping";
export type { ItemGroup, ItemSection } from "./grouping";

export {
  DEFAULT_PAGE_SIZE,
  enabledIds,
  firstEnabledId,
  lastEnabledId,
  listIntent,
  moveTarget,
  rowIndex,
} from "./keyboard";
export type {
  KeyStroke,
  ListIntent,
  ListIntentOptions,
  ListStep,
  NavigableRow,
} from "./keyboard";

export { isTypeaheadKey, typeaheadStep } from "./typeahead";
export type { TypeaheadRow, TypeaheadStep } from "./typeahead";

export {
  emptySelection,
  extendSelection,
  selectAllIn,
  selectRow,
  selectionHas,
  selectionOf,
  toggleRow,
  withoutRow,
} from "./selection";
export type { Selection, SelectionMode } from "./selection";

export { DEFAULT_OVERSCAN, indexAtOffset, listWindow, offsetOfIndex, scrollToIndex } from "./windowing";
export type { ListAlign, ListWindow, ListWindowInput } from "./windowing";

export { STICKING, STICK_THRESHOLD, atEnd, stickToBottom } from "./stick-to-bottom";
export type { StickInput, StickState } from "./stick-to-bottom";

export {
  IDLE_INLINE_EDIT,
  editingId,
  inlineEditInputKeydown,
  inlineEditKeydown,
  inlineEditStep,
} from "./inline-edit";
export type {
  InlineEditAction,
  InlineEditEndReason,
  InlineEditIntent,
  InlineEditPhase,
  InlineEditStartReason,
  InlineEditStep,
} from "./inline-edit";

// async-options, scroll-picker and the two tree modules are part of this domain, so they are
// re-exported here: a module that only a deep import can reach is a module the domain does not ship.
export {
  DEFAULT_DEBOUNCE,
  initialAsyncOptions,
  asyncOptionsStep,
  canLoadMore,
} from "./async-options";
export type {
  AsyncOptionsStatus,
  AsyncOptionsPagination,
  AsyncOptionsRequest,
  AsyncOptionsPage,
  AsyncOptionsState,
  AsyncOptionsInit,
  AsyncOptionsEvent,
  AsyncOptionsStep,
} from "./async-options";

export {
  DEFAULT_TICKS,
  DEFAULT_SETTLE,
  DEFAULT_DECELERATION,
  DEFAULT_FLING_VELOCITY,
  pickerOffsetOfIndex,
  pickerIndexAtOffset,
  pickerIndex,
  pickerSettle,
  pickerWheel,
  pickerRest,
  pickerTicks,
} from "./scroll-picker";
export type {
  PickerGeometry,
  PickerIndexInput,
  PickerSettleInput,
  PickerSettle,
  PickerMotion,
  PickerWheelInput,
  PickerWheelOptions,
  PickerRestOptions,
  PickerTicksInput,
  PickerTick,
  PickerTicks,
} from "./scroll-picker";

export {
  treeChecked,
  treeToggleChecked,
} from "./tree-checked";
export type {
  TreeCheck,
  TreeCheckOptions,
} from "./tree-checked";

export {
  treeCollection,
  treeRows,
  treeExpand,
  treeCollapse,
  treeToggle,
  treeWindow,
  treeMove,
  treeIntent,
} from "./tree-collection";
export type {
  TreeNode,
  TreeData,
  TreeCollection,
  TreeCollectionRow,
  TreeWindowInput,
  TreeMove,
  TreeIntent,
} from "./tree-collection";
export { moveTreeNode, validateTreeMove } from "./tree-reorder";
export type {
  TreeDropPosition,
  TreeMoveConstraint,
  TreeMoveRejection,
  TreeMoveRequest,
  TreeMoveValidation,
} from "./tree-reorder";
export { comboboxCreateText, comboboxEffectiveQuery, comboboxSelectedLabel } from "./combobox-text";
export type { ComboboxTextOption } from "./combobox-text";
