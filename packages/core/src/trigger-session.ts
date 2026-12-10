// Trigger-menu session behavior for text fields and rich text editors.
//
// This is the shared engine behind editor-style trigger menus: trigger and
// argument levels, async items, dismissal memory, keyboard highlight, native
// input/textarea adaptation, and caret-anchored popup positioning.
//
// @stable

export { createTriggerSession, closedTriggerSession, isTriggerSessionEditor } from "./bindings/trigger-session";
export type {
  TriggerChosenToken,
  TriggerEditorChange,
  TriggerLoadStatus,
  TriggerOpenReason,
  TriggerSelectDetails,
  TriggerSession,
  TriggerSessionEditor,
  TriggerSessionOptions,
  TriggerSessionState,
  TriggerTokenSink,
} from "./bindings/trigger-session";
export type {
  TriggerDefinition,
  TriggerItemsSource,
  TriggerMenuArgument,
  TriggerMenuDataItem,
} from "./primitives/trigger-menu-logic";
export { createTriggerFieldEditor, textFieldAdapter } from "./bindings/trigger-field-editor";
export type { TriggerFieldElement } from "./bindings/trigger-field-editor";
export { createTriggerPanel } from "./bindings/trigger-panel";
export { diffText } from "./foundation/text-trigger";
export type { TriggerPanel, TriggerPanelApi } from "./bindings/trigger-panel";
export type { TextOffsetRange } from "./foundation/text-trigger";
