// The agent surface for Web Components: describe what is on screen and drive
// custom elements through their bound primitive APIs and user-event surface.
//
// @stable — follows semver.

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
} from "@bevelo/core/agent";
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
} from "@bevelo/core/agent";
