// The tool registry: which tools exist, which key selects each one, and which one is active.
//
// Internal. The session exposes it as `session.tools`, and only its type is part of the public
// surface; nothing here is exported at runtime. The registry is the one place that switches
// tools, so the order of the switch is written once: the old tool's `cancel` and `deactivate`
// run before the new tool's `activate`, and an uncommitted gesture on the old tool never outlives
// its tool.
//
// The registry holds no context of its own. Each lifecycle call gets a fresh one from the session,
// because a tool may not keep a context past its handler and the camera and selection that the
// context reflects are the session's to decide.
//
// @experimental — follows the tool contract in tool.ts.

import type { CanvasElement } from "./types";
import type { CanvasTool, ToolContext, ToolFactory } from "./tool";

/** The id of the tool that is always present and is the fallback when the active one is removed. */
export const SELECT_TOOL_ID = "select";

/** The registry a session exposes. Its methods are the whole public surface of tool switching. */
export interface CanvasToolRegistry<T extends CanvasElement = CanvasElement> {
  /** Instantiates the factory and registers the tool under its id, with optional shortcut keys. Throws on a duplicate id or an already-bound key. */
  register(factory: ToolFactory<T>, keys?: readonly string[]): void;
  /** Removes a tool. If it is active the registry falls back to 'select'. Throws for 'select' (the fallback can never be removed). */
  unregister(id: string): void;
  /** Switches the active tool: cancel() then deactivate() on the old, activate() on the new. Throws on an unknown id. */
  use(id: string): void;
  current(): string;
  ids(): readonly string[];
}

/** What the registry is given by the session. */
export interface ToolRegistryOptions<T extends CanvasElement> {
  /** A fresh context, built for the moment a lifecycle call happens. */
  readonly context: () => ToolContext<T>;
  /** Runs when the active tool cancels during a switch or unregister, before the next tool activates. */
  readonly onSwitch?: () => void;
  /** Runs after the active tool changes, so the session can invalidate the overlay that belonged to the old one. */
  readonly changed: () => void;
}

/** The registry as the session holds it: the public surface, plus the key lookup the session needs. */
export interface ToolRegistry<T extends CanvasElement> extends CanvasToolRegistry<T> {
  /** The id bound to a shortcut key, or `undefined`. */
  bound(key: string): string | undefined;
  /** The active tool itself, for the session to dispatch events to and to compose the overlay from. */
  activeTool(): CanvasTool<T>;
  /** Activates the current tool. The session calls it once, after the default tools are registered. */
  start(): void;
}

interface Entry<T extends CanvasElement> {
  readonly tool: CanvasTool<T>;
  readonly keys: readonly string[];
}

export function createToolRegistry<T extends CanvasElement>(options: ToolRegistryOptions<T>): ToolRegistry<T> {
  const tools = new Map<string, Entry<T>>();
  const keyOwner = new Map<string, string>();
  let active = SELECT_TOOL_ID;

  const entryOf = (id: string): Entry<T> => {
    const entry = tools.get(id);
    if (entry === undefined) throw new Error(`tool registry: no tool with id "${id}"`);
    return entry;
  };

  /** Runs a lifecycle hook on a tool with a context built for this moment. */
  const switchTo = (id: string): void => {
    const next = entryOf(id).tool;
    const previous = tools.get(active);
    if (previous !== undefined) {
      previous.tool.cancel?.(options.context());
      options.onSwitch?.();
      previous.tool.deactivate?.(options.context());
    }
    active = id;
    next.activate?.(options.context());
    options.changed();
  };

  return {
    register(factory: ToolFactory<T>, keys: readonly string[] = []): void {
      // The factory runs first: the id it names is the only key the registry knows the tool by.
      const tool = factory();
      if (tools.has(tool.id)) throw new Error(`tool registry: a tool with id "${tool.id}" is already registered`);
      // Check every key before touching state, so a rejected registration leaves nothing behind.
      const seen = new Set<string>();
      for (const key of keys) {
        const owner = keyOwner.get(key);
        if (owner !== undefined) throw new Error(`tool registry: key "${key}" is already bound to "${owner}"`);
        if (seen.has(key)) throw new Error(`tool registry: key "${key}" is listed twice for "${tool.id}"`);
        seen.add(key);
      }
      tools.set(tool.id, { tool, keys });
      for (const key of keys) keyOwner.set(key, tool.id);
    },

    unregister(id: string): void {
      if (id === SELECT_TOOL_ID) throw new Error(`tool registry: "${SELECT_TOOL_ID}" is the fallback and cannot be removed`);
      const entry = entryOf(id);
      if (active === id) {
        // The removed tool gets the same lifecycle a switch would give it, so an uncommitted
        // gesture is dropped before the fallback takes over.
        entry.tool.cancel?.(options.context());
        options.onSwitch?.();
        entry.tool.deactivate?.(options.context());
        active = SELECT_TOOL_ID;
        entryOf(SELECT_TOOL_ID).tool.activate?.(options.context());
        options.changed();
      }
      tools.delete(id);
      for (const key of entry.keys) keyOwner.delete(key);
    },

    use(id: string): void {
      // Re-selecting the active tool is not a switch: its gesture, if any, carries on.
      if (id === active) {
        entryOf(id);
        return;
      }
      switchTo(id);
    },

    current: () => active,

    ids: () => [...tools.keys()],

    bound: (key: string) => keyOwner.get(key),

    activeTool: () => entryOf(active).tool,

    start(): void {
      entryOf(active).tool.activate?.(options.context());
      options.changed();
    },
  };
}
