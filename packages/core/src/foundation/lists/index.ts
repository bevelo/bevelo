// The lists foundation's public surface. One module per question — navigation,
// type-ahead, selection, filtering, grouping, windowing, stick-to-bottom, inline
// editing and findable rows — so a component imports only the behaviour it needs
// and each test stays about one decision. This file is what the package re-exports;
// nothing in core imports it, so a component that uses one behaviour does not pay
// for the others.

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
