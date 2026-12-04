// Framework-neutral DOM binding for primitive parts: applies live attributes
// without triggering framework re-renders, attaches unmapped native listeners,
// runs slot `bind()` hooks when awake, and connects instances to the agent
// registry.
//
// @stable

import {
  notifyAgentCommit,
  registerAgentComponent,
  registerAgentElement,
  unregisterAgentComponent,
  unregisterAgentElement,
  type AgentActionSpec,
} from "./agent-hooks";
import type { AttrValue } from "../description";
import type {
  PartAddress,
  PrimitiveBoundContext,
  PrimitiveInstance,
  PrimitiveOptions,
  SlotDefinition,
} from "../primitive";

/** Describes which DOM events the host adapter already attaches itself. */
export interface BindHost {
  readonly attaches: "all" | readonly string[];
}

export interface BoundPartHandle {
  /** Re-sync listeners/attributes after an option or render update. */
  sync(address?: PartAddress): void;
  /**
   * Unbind listeners, slot effects, and agent registration. With `leaving`,
   * the element leaves the page with its owner, so its live attributes stay
   * as they are rather than change on their way out.
   */
  dispose(options?: { readonly leaving?: boolean }): void;
}

function applyLiveAttrs(
  el: HTMLElement,
  previous: Record<string, AttrValue>,
  next: Record<string, AttrValue>,
): Record<string, AttrValue> {
  for (const key of Object.keys(previous)) {
    if (!(key in next) || next[key] === undefined || next[key] === null || next[key] === false) {
      el.removeAttribute(key);
    }
  }
  const applied: Record<string, AttrValue> = {};
  for (const [key, value] of Object.entries(next)) {
    if (value === undefined || value === null || value === false) {
      el.removeAttribute(key);
      continue;
    }
    applied[key] = value;
    const text = value === true ? "" : String(value);
    if (el.getAttribute(key) !== text) {
      el.setAttribute(key, text);
    }
  }
  return applied;
}

/** The api methods a primitive declared for agents, bound to its instance. An
 * undeclared method is not published: only the declaration says which methods
 * are operations and which are plumbing for the parts. */
function publishedActions(
  api: Record<string, unknown>,
  specs: Readonly<Record<string, AgentActionSpec | undefined>> | undefined,
): { api: Record<string, unknown>; specs: Record<string, AgentActionSpec> } {
  const published: Record<string, unknown> = {};
  const declared: Record<string, AgentActionSpec> = {};
  for (const [name, spec] of Object.entries(specs ?? {})) {
    if (spec !== undefined && typeof api[name] === "function") {
      published[name] = api[name];
      // A confirmation reads the whole api (a menu looks its item up), not the
      // published subset the agent sees.
      const confirm = spec.confirm;
      declared[name] =
        confirm === undefined ? spec : { ...spec, confirm: (args: readonly unknown[]) => confirm(args, api) };
    }
  }
  return { api: published, specs: declared };
}

/**
 * Bind a mounted `HTMLElement` to a primitive slot.
 *
 * - Runs `slot.bind(el, ctx)` once awake (or immediately when awake).
 * - Mirrors `slot.live` attributes directly on `el` whenever live or render state
 *   changes, keeping highlight/drag writes off the framework render cycle.
 * - Attaches any `slot.on` listeners not already attached by the host adapter.
 * - Registers the root/agent-designated element with `agent.ts`.
 */
export function bindPart<Options extends PrimitiveOptions, State, Api>(
  instance: PrimitiveInstance<Options, State, Api>,
  name: string,
  el: HTMLElement,
  initialAddress?: PartAddress,
  host: BindHost = { attaches: [] },
): BoundPartHandle {
  let address: PartAddress = initialAddress ?? {};
  let disposed = false;
  let slotCleanup: (() => void) | undefined;
  let slotBound = false;
  let appliedLive: Record<string, AttrValue> = {};
  const attachedListeners = new Map<
    string,
    { current: (event: Event) => void; wrapper: (event: Event) => void }
  >();
  let agentRegistered = false;
  registerAgentElement(el);
  const commitListeners = new Set<() => void>();

  const attachedSet = host.attaches === "all" ? null : new Set(host.attaches);

  const slotOf = (): SlotDefinition<Options, State, Api> | undefined =>
    instance.slotDefinition(name);

  const syncListeners = (): void => {
    if (attachedSet === null) {
      return;
    }
    const part = instance.part(name, address);
    const desired = part?.on ?? {};
    for (const [type, entry] of attachedListeners) {
      if (!(type in desired) || attachedSet.has(type)) {
        el.removeEventListener(type, entry.wrapper);
        attachedListeners.delete(type);
      }
    }
    for (const [type, handler] of Object.entries(desired)) {
      if (attachedSet.has(type)) {
        continue;
      }
      const existing = attachedListeners.get(type);
      if (existing !== undefined) {
        existing.current = handler;
        continue;
      }
      const entry = {
        current: handler,
        wrapper: (event: Event): void => {
          entry.current(event);
        },
      };
      el.addEventListener(type, entry.wrapper);
      attachedListeners.set(type, entry);
    }
  };

  const syncLive = (): void => {
    const slot = slotOf();
    if (slot?.live === undefined) {
      if (Object.keys(appliedLive).length > 0) {
        appliedLive = applyLiveAttrs(el, appliedLive, {});
      }
      return;
    }
    const next = slot.live(instance.get(), instance.options(), address);
    appliedLive = applyLiveAttrs(el, appliedLive, next);
  };

  const ensureSlotBound = (): void => {
    if (slotBound || disposed || !instance.isAwake()) {
      return;
    }
    const slot = slotOf();
    if (slot === undefined) {
      return;
    }
    if (slot.role !== undefined && !el.hasAttribute("role")) {
      el.setAttribute("role", slot.role);
    }
    if (slot.bind !== undefined) {
      slotBound = true;
      const ctx: PrimitiveBoundContext<Options, State, Api> = {
        api: instance.api,
        get: instance.get,
        options: instance.options,
        emit: instance.emit,
        address: () => address,
        subscribe: instance.subscribe,
        subscribeLive: instance.subscribeLive,
        subscribeFirst: instance.subscribeFirst,
        update: instance.update,
        onCommit: (listener) => {
          commitListeners.add(listener);
          return () => {
            commitListeners.delete(listener);
          };
        },
      };
      const cleanup = slot.bind(el, ctx);
      if (typeof cleanup === "function") {
        slotCleanup = cleanup;
      }
    }
    const agentConfig = instance.agentConfig;
    const configuredSlots = agentConfig?.slot;
    const matchesConfigured = configuredSlots === undefined
      ? name === "root"
      : Array.isArray(configuredSlots)
        ? configuredSlots.includes(name)
        : configuredSlots === name;
    const isAgentHost = matchesConfigured || slot.portal === true;
    if (isAgentHost && !agentRegistered) {
      const contract = agentConfig?.contract?.({
        api: instance.api,
        get: instance.get,
      });
      const actions = publishedActions(
        instance.api as unknown as Record<string, unknown>,
        agentConfig?.actions as Readonly<Record<string, AgentActionSpec | undefined>> | undefined,
      );
      registerAgentComponent(el, {
        component: instance.name,
        api: actions.api,
        specs: actions.specs,
        ...(contract === undefined ? {} : { agent: contract }),
        ...(agentConfig?.secret === true ? { secret: true } : {}),
      });
      agentRegistered = true;
    }
  };

  const syncAll = (nextAddress?: PartAddress, committed = false): void => {
    if (disposed) {
      return;
    }
    if (nextAddress !== undefined) {
      address = nextAddress;
    }
    ensureSlotBound();
    syncLive();
    syncListeners();
    if (committed) {
      notifyAgentCommit(el);
      for (const listener of commitListeners) {
        listener();
      }
    }
  };

  const offRender = instance.subscribe(() => {
    if (disposed) {
      return;
    }
    ensureSlotBound();
    syncListeners();
  });
  const offLive = instance.subscribeLive(() => {
    if (disposed) {
      return;
    }
    ensureSlotBound();
    syncLive();
    notifyAgentCommit(el);
  });

  syncAll();

  return {
    sync(nextAddress) {
      syncAll(nextAddress, true);
    },
    dispose(options) {
      if (disposed) {
        return;
      }
      disposed = true;
      commitListeners.clear();
      offRender();
      offLive();
      for (const [type, entry] of attachedListeners) {
        el.removeEventListener(type, entry.wrapper);
      }
      attachedListeners.clear();
      if (options?.leaving !== true && Object.keys(appliedLive).length > 0) {
        appliedLive = applyLiveAttrs(el, appliedLive, {});
      }
      slotCleanup?.();
      slotCleanup = undefined;
      if (agentRegistered) {
        unregisterAgentComponent(el);
        agentRegistered = false;
      }
      unregisterAgentElement(el);
    },
  };
}
