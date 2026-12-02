// The public surface of @bevelo/web: the preset strict elements plus the
// runtime pieces around them. Each element class wraps one primitive, exposes
// the instance and api on a connected host, and carries a static render() for
// server markup.


// The distribution: one class per component plus the runtime that makes them elements.
export * from "./elements";
export type { OverlayActionDetail } from "./strict/overlay-parts";
export type {
  FormValue,
  ReportDetail,
  StrictElementConstructor,
  StrictElementEvents,
  StrictElementInstance,
  StrictElementProps,
  StrictEventMap,
  StrictFormControl,
} from "./strict/element";
export { definePreferencesElements } from "./preferences";
export type { UiPreferencesElement } from "./preferences";
export {
  attributeNameFor,
  coercionForKind,
  codecFor,
  elementBase,
  hasElementRegistry,
  registerElement,
  createReporter,
  detailOf,
  eventNameFor,
  reportEvent,
  adoptServerMarkup,
  renderElementMarkup,
} from "./runtime/index";
export type {
  Codec,
  Coercion,
  HydrationStatus,
  RenderElementOptions,
} from "./runtime/index";

export { StrictVirtualListElement } from "./virtual-list-strict";
export { StrictSortableBoardElement } from "./sortable-board-strict";

export {
  act,
  agentToolSurface,
  agentTools,
  createAgent,
  createHistory,
  observe,
  query,
  registerAgentComponent,
  registerAgentTools,
  registerTools,
  resetAgentRefs,
  snapshot,
  unregisterAgentComponent,
} from "./agent";
export type {
  AgentAction,
  AgentAllow,
  AgentChange,
  AgentComponentInfo,
  AgentContract,
  AgentGuardStep,
  AgentHistory,
  AgentHistoryEntry,
  AgentInstance,
  AgentNode,
  AgentQuery,
  AgentResult,
  AgentSnapshot,
  AgentStates,
  AgentToolSpec,
  AgentUndoReport,
  CreateAgentOptions,
  ObserveMeta,
  ObserveSource,
} from "./agent";
