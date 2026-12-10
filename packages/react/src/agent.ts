// The agent surface for a React host: describe what is on screen and do the one
// thing a user would do next. Components register themselves as they render, so
// the same functions drive a React page and a test.
//
// @experimental — may change in any minor release.
export {
  act,
  agentTools,
  createAgent,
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
  AgentGuardStep,
  AgentInstance,
  AgentNode,
  AgentQuery,
  AgentRefusal,
  AgentResult,
  AgentSnapshot,
  AgentStates,
  AgentToolSpec,
  CreateAgentOptions,
} from "@bevelo/core/agent";

/** Summary metadata describing an agent-operable component. */
export interface AgentComponent {
  readonly id?: string;
  readonly component: string;
  readonly name?: string;
  readonly role?: string;
}

/** One recorded step during an interactive agent run. */
export interface AgentStep {
  readonly id: string;
  readonly action: string;
  readonly target?: string;
  readonly result?: unknown;
}

export { registerAgentTools as registerTools } from "@bevelo/core/agent";

export type { AgentChange as ObservedChange } from "@bevelo/core/agent";
