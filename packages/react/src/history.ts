// Page history for a React host: the change entries the agent layer records,
// with helpers to describe and stage them.
//
// @experimental — may change in any minor release.
import {
  createHistory as createAgentHistory,
  type AgentHistoryEntry,
  type AgentChange,
} from "@bevelo/core/agent";

/**
 * One change entry recorded in the page history.
 */
export interface HistoryEntry {
  readonly id: string;
  readonly ref: string;
  readonly label: string;
  readonly key: string;
  readonly value: unknown;
  readonly previous: unknown;
  readonly source: string;
  readonly reason: string;
  readonly reverted?: boolean;
  readonly redacted?: boolean;
  readonly agentEntry?: AgentHistoryEntry;
}

/**
 * Options for `createHistory`.
 */
export interface HistoryOptions {
  readonly within?: Element | Document | (() => Element | null | undefined);
  readonly keys?: readonly string[];
  readonly coalesce?: boolean;
}

/**
 * Formats a history entry into a human-readable sentence.
 */
export function describeEntry(entry: HistoryEntry): string {
  const actor = entry.source === "agent" ? "Agent" : "You";
  const value =
    entry.redacted === true
      ? "[redacted]"
      : Array.isArray(entry.value)
        ? entry.value.join(", ") || "none"
        : String(entry.value ?? "");
  return `${actor} set ${entry.label} to ${value}`;
}

/**
 * Computes the net change summary from a list of history entries.
 */
export function stageChanges(
  entries: readonly HistoryEntry[],
): Array<Pick<HistoryEntry, "ref" | "label" | "key" | "value" | "previous">> {
  const map = new Map<string, Pick<HistoryEntry, "ref" | "label" | "key" | "value" | "previous">>();
  for (const entry of entries) {
    if (entry.reverted) continue;
    const id = `${entry.ref}:${entry.key}`;
    const existing = map.get(id);
    if (existing) {
      map.set(id, { ...existing, value: entry.value });
    } else {
      map.set(id, {
        ref: entry.ref,
        label: entry.label,
        key: entry.key,
        value: entry.value,
        previous: entry.previous,
      });
    }
  }
  return [...map.values()];
}

/**
 * Creates a history observer backed by Bevelo's agent history journal.
 */
export function createHistory(options: HistoryOptions = {}) {
  const target = typeof options.within === "function" ? options.within() : options.within;
  const within =
    (typeof Element !== "undefined" && target instanceof Element) ||
    (typeof Document !== "undefined" && target instanceof Document)
      ? target
      : undefined;
  const base = createAgentHistory(within ? { within } : {});
  const listeners = new Set<() => void>();
  let entries: HistoryEntry[] = [];
  let seq = 0;

  const toHistoryEntry = (raw: AgentHistoryEntry): HistoryEntry => {
    const first: AgentChange | undefined = raw.result.changes?.[0];
    const targetRef = "target" in raw.action ? raw.action.target : "";
    return {
      id: `${raw.at}-${++seq}`,
      ref: first?.ref ?? targetRef,
      label: first?.name ?? (targetRef || raw.action.kind),
      key: first?.change ?? raw.action.kind,
      value: first?.to,
      previous: first?.from,
      source: raw.source,
      reason: raw.action.kind,
      agentEntry: raw,
    };
  };

  base.subscribe((raw) => {
    entries = [...entries, toHistoryEntry(raw)];
    listeners.forEach((l) => l());
  });

  return {
    get entries() {
      return entries;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    undo() {
      return base.undo();
    },
    clear() {
      base.clear();
      entries = [];
      listeners.forEach((l) => l());
    },
    dispose() {
      base.dispose();
      listeners.clear();
    },
  };
}

export type StagedChange = ReturnType<typeof stageChanges>[number];
