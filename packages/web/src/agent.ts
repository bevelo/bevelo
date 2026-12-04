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
  resetAgentRefs,
  snapshot,
  unregisterAgentComponent,
} from "@bevelo/core/agent";
export type {
  AgentAction,
  AgentAllow,
  AgentCandidate,
  AgentChange,
  AgentComponentInfo,
  AgentContract,
  AgentGuardStep,
  AgentHistory,
  AgentHistoryEntry,
  AgentInstance,
  AgentNode,
  AgentQuery,
  AgentRefusal,
  AgentResult,
  AgentSnapshot,
  AgentStates,
  AgentToolSpec,
  AgentUndoReport,
  CreateAgentOptions,
  ObserveMeta,
  ObserveSource,
} from "@bevelo/core/agent";
