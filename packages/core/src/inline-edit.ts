// Inline editing sessions for values shown in place: grid cells, row titles and
// compact editable text. The behavior owns the session state machine, keyboard
// save/cancel mapping, input focus and refusal handling; hosts own markup,
// values, validation, persistence, navigation and undo.
//
// @experimental — may change in any minor release.

export { createInlineEdit, plaintextEditAdapter } from "./bindings/inline-edit";
export type {
  InlineEditBinding,
  InlineEditCommitDetails,
  InlineEditElementAction,
  InlineEditElementAdapter,
  InlineEditNavigationDetails,
  InlineEditOptions,
  PlaintextEditAdapterOptions,
  InlineEditStartDetails,
} from "./bindings/inline-edit";
export type {
  InlineEditAction,
  InlineEditEndReason,
  InlineEditIntent,
  InlineEditNavigationReason,
  InlineEditPhase,
  InlineEditStartReason,
  InlineEditStep,
} from "./foundation/lists/inline-edit";
