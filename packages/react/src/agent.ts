// The agent surface for a React host: describe what is on screen and do the one
// thing a user would do next. Components register themselves as they render, so
// the same functions drive a React page and a test.
export {
  act,
  agentTools,
  query,
  registerAgentComponent,
  resetAgentRefs,
  snapshot,
  unregisterAgentComponent,
} from "@ui-kit/core/agent";
export type {
  AgentAction,
  AgentChange,
  AgentComponentInfo,
  AgentNode,
  AgentQuery,
  AgentResult,
  AgentSnapshot,
  AgentStates,
} from "@ui-kit/core/agent";
