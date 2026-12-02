// Lightweight kernel-side registration store for agent/devtools inspection.
// Kept free of `agent.ts` and `a11y.ts` so `bindPart` never forces the agent
// inspection graph into application bundles unless the host imports `agent`.
//
// Internal module: not a public subpath.

/** Contract a component may expose for semantic agent undo. */
export interface AgentContract {
  /** The component's current value, or undefined when it has none to report. */
  state(): string | undefined;
  /** Writes a previous value back. False means the component refused it. */
  restore(value: string): boolean;
}

/** What a live kit component tells the agent about itself. */
export interface AgentComponentInfo {
  /** The component's definition name, like "button". */
  readonly component: string;
  /** Its imperative api; the function-valued keys become `actions`. */
  readonly api: Record<string, unknown>;
  /** Semantic undo for the component's value, when it offers one. */
  readonly agent?: AgentContract;
  /** When true, snapshot/off-page records redact the component's value as `"[redacted]"`. */
  readonly secret?: boolean;
}

/** Optional runtime hooks wired when `@bevelo/core/agent` is loaded. */
export interface AgentRuntimeHooks {
  onUnregisterComponent?(element: Element, info: AgentComponentInfo): void;
  onCommit?(root: Element): void;
}

const components = new WeakMap<Element, AgentComponentInfo>();
const kitElements = new WeakSet<Element>();
let runtimeHooks: AgentRuntimeHooks | undefined;

/** Connects the agent runtime to kernel registration and commit events. */
export function attachAgentRuntime(hooks: AgentRuntimeHooks | undefined): void {
  runtimeHooks = hooks;
}

/** Returns registered component metadata for `element`, if any. */
export function getRegisteredAgentComponent(element: Element): AgentComponentInfo | undefined {
  return components.get(element);
}

/** Returns whether `element` is owned by a bound primitive slot. */
export function isRegisteredAgentElement(element: Element): boolean {
  return kitElements.has(element);
}

/** Marks an element as owned by a primitive slot so agent edits treat its value as state-backed. */
export function registerAgentElement(element: Element): void {
  kitElements.add(element);
}

/** Removes a primitive slot element marker on dispose. */
export function unregisterAgentElement(element: Element): void {
  kitElements.delete(element);
}

/** Notifies active `observe()` subscribers when a primitive instance commits DOM updates. */
export function notifyAgentCommit(root: Element): void {
  runtimeHooks?.onCommit?.(root);
}

/** Called by the runtime when an instance is created. */
export function registerAgentComponent(element: Element, info: AgentComponentInfo): void {
  components.set(element, info);
  kitElements.add(element);
}

/** Called by the runtime when an instance is disposed. */
export function unregisterAgentComponent(element: Element): void {
  const info = components.get(element);
  components.delete(element);
  kitElements.delete(element);
  if (info !== undefined) {
    runtimeHooks?.onUnregisterComponent?.(element, info);
  }
}
