// The agent surface for Solid: describe what is on screen and drive components
// through their published APIs and user-event surface.
//
// @experimental — may change in any minor release.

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
