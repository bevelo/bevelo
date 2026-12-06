// Agent tool specs over a CanvasSession and multi-actor collaboration hub
// (leases, atomic transactions, actor-isolated undo/redo, and bounded queries).
//
// @experimental — may change in any minor release.

import type { AlignMode } from "./align";
import type { ArrangeMode } from "./arrange";
import { readField } from "./fields";
import type { CanvasSession } from "./session";
import type { Rect } from "./surface";
import type { CanvasEditableDocument, CanvasElement } from "./types";

export interface CanvasLease {
  readonly actorId: string;
  readonly expiresAt: number;
}

export type CanvasCollabOp<T extends CanvasElement = CanvasElement> =
  | { readonly op: "insert"; readonly element: T }
  | { readonly op: "set"; readonly id: string; readonly field: string; readonly value: unknown; readonly expected?: unknown }
  | { readonly op: "delete"; readonly id: string };

export interface CanvasCollabConflict {
  readonly id: string;
  readonly holder: string;
  readonly field?: string | undefined;
  readonly reason?: "lease" | "stale" | undefined;
}

export interface CanvasLeaseResult {
  readonly ok: boolean;
  readonly leased: readonly string[];
  readonly conflicts: readonly CanvasCollabConflict[];
}

export interface CanvasCollabTxOptions {
  readonly bypassLease?: boolean | undefined;
}

export interface CanvasCollabTxResult {
  readonly ok: boolean;
  readonly applied: number;
  readonly conflicts: readonly CanvasCollabConflict[];
  readonly notifiedHolders?: readonly string[] | undefined;
}

export interface CanvasSelectiveUndoResult {
  readonly ok: boolean;
  readonly reverted: number;
  readonly skipped: readonly { readonly id: string; readonly field?: string | undefined }[];
}

export interface CanvasRegionQueryOptions<T extends CanvasElement = CanvasElement> {
  readonly limit?: number | undefined;
  readonly filter?: ((element: T) => boolean) | undefined;
}

export interface CanvasRegionQueryResult {
  readonly total: number;
  readonly truncated: boolean;
  readonly items: readonly {
    readonly id: string;
    readonly bounds: Rect;
    readonly order: string;
    readonly label?: string | undefined;
  }[];
}

export interface CanvasCollabHubOptions<T extends CanvasElement = CanvasElement> {
  readonly document: CanvasEditableDocument<T>;
  readonly now?: (() => number) | undefined;
  readonly defaultLeaseMs?: number | undefined;
  readonly describe?: ((element: T) => string) | undefined;
}

export interface CanvasCollabHub<T extends CanvasElement = CanvasElement> {
  acquireLease(actorId: string, ids: readonly string[], ttlMs?: number): CanvasLeaseResult;
  releaseLease(actorId: string, ids?: readonly string[]): void;
  leaseOf(id: string): CanvasLease | undefined;
  activeLeases(): ReadonlyMap<string, CanvasLease>;
  transact(actorId: string, ops: readonly CanvasCollabOp<T>[], options?: CanvasCollabTxOptions): CanvasCollabTxResult;
  undo(actorId: string): boolean;
  selectiveUndo(actorId: string): CanvasSelectiveUndoResult;
  redo(actorId: string): boolean;
  queryRegion(rect: Rect, options?: CanvasRegionQueryOptions<T>): CanvasRegionQueryResult;
}

/** Creates a multi-actor coordination hub over a canvas document. */
export function createCanvasCollabHub<T extends CanvasElement = CanvasElement>(
  options: CanvasCollabHubOptions<T>,
): CanvasCollabHub<T> {
  const { document } = options;
  const now = options.now ?? Date.now;
  const defaultLeaseMs = options.defaultLeaseMs ?? 10_000;
  const leases = new Map<string, CanvasLease>();
  interface HistoryEntry {
    readonly op: CanvasCollabOp<T>;
    readonly written?: unknown;
  }
  const undoStacks = new Map<string, HistoryEntry[][]>();
  const redoStacks = new Map<string, HistoryEntry[][]>();

  const liveLease = (id: string, ts: number): CanvasLease | undefined => {
    const entry = leases.get(id);
    if (entry === undefined) return undefined;
    if (entry.expiresAt <= ts) {
      leases.delete(id);
      return undefined;
    }
    return entry;
  };

  const findConflicts = (actorId: string, ids: Iterable<string>, ts: number): CanvasCollabConflict[] => {
    const conflicts: CanvasCollabConflict[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      const lease = liveLease(id, ts);
      if (lease !== undefined && lease.actorId !== actorId) {
        conflicts.push({ id, holder: lease.actorId, reason: "lease" });
      }
    }
    return conflicts;
  };

  const opId = (op: CanvasCollabOp<T>): string => (op.op === "insert" ? op.element.id : op.id);

  const findStaleConflicts = (ops: readonly CanvasCollabOp<T>[]): CanvasCollabConflict[] => {
    const stale: CanvasCollabConflict[] = [];
    for (const op of ops) {
      if (op.op !== "set" || !("expected" in op)) continue;
      const el = document.get(op.id);
      if (el === undefined || !Object.is(readField(el, op.field), op.expected)) {
        stale.push({ id: op.id, holder: "stale", field: op.field, reason: "stale" });
      }
    }
    return stale;
  };

  const runOps = (actorId: string, ops: readonly CanvasCollabOp<T>[], txOptions?: CanvasCollabTxOptions) => {
    const leaseConflicts = findConflicts(actorId, ops.map(opId), now());
    if (!txOptions?.bypassLease && leaseConflicts.length > 0) {
      return { conflicts: leaseConflicts, applied: 0, inverse: [] as HistoryEntry[], notifiedHolders: undefined };
    }
    const staleConflicts = findStaleConflicts(ops);
    if (staleConflicts.length > 0) {
      return { conflicts: staleConflicts, applied: 0, inverse: [] as HistoryEntry[], notifiedHolders: undefined };
    }
    const notifiedHolders =
      txOptions?.bypassLease && leaseConflicts.length > 0
        ? [...new Set(leaseConflicts.map((c) => c.holder))]
        : undefined;
    const inverse: HistoryEntry[] = [];
    let applied = 0;
    for (const op of ops) {
      if (op.op === "insert") {
        if (document.has(op.element.id)) continue;
        document.insert(op.element);
        inverse.push({ op: { op: "delete", id: op.element.id } });
        applied += 1;
      } else {
        const el = document.get(op.id);
        if (el === undefined) continue;
        if (op.op === "set") {
          const prev = readField(el, op.field);
          if (Object.is(prev, op.value)) continue;
          document.set(op.id, op.field, op.value);
          inverse.push({ op: { op: "set", id: op.id, field: op.field, value: prev }, written: op.value });
        } else {
          document.delete(op.id);
          inverse.push({ op: { op: "insert", element: el } });
        }
        applied += 1;
      }
    }
    inverse.reverse();
    return { conflicts: [] as CanvasCollabConflict[], applied, inverse, notifiedHolders };
  };

  const pushStack = (stacks: Map<string, HistoryEntry[][]>, actorId: string, ops: HistoryEntry[]): void => {
    let list = stacks.get(actorId);
    if (list === undefined) stacks.set(actorId, (list = []));
    list.push(ops);
  };

  const stepHistory = (
    actorId: string,
    from: Map<string, HistoryEntry[][]>,
    to: Map<string, HistoryEntry[][]>,
  ): boolean => {
    const stack = from.get(actorId);
    const tx = stack?.pop();
    if (tx === undefined) return false;
    const res = runOps(actorId, tx.map((entry) => entry.op));
    if (res.conflicts.length > 0) {
      stack!.push(tx);
      return false;
    }
    if (res.inverse.length > 0) pushStack(to, actorId, res.inverse);
    return true;
  };

  return {
    acquireLease(actorId, ids, ttlMs = defaultLeaseMs) {
      const ts = now();
      const conflicts = findConflicts(actorId, ids, ts);
      if (conflicts.length > 0) return { ok: false, leased: [], conflicts };
      const expiresAt = ts + Math.max(1, ttlMs);
      for (const id of ids) leases.set(id, { actorId, expiresAt });
      return { ok: true, leased: [...ids], conflicts: [] };
    },
    releaseLease(actorId, ids) {
      if (ids === undefined) {
        for (const [id, lease] of leases) if (lease.actorId === actorId) leases.delete(id);
        return;
      }
      for (const id of ids) if (leases.get(id)?.actorId === actorId) leases.delete(id);
    },
    leaseOf: (id) => liveLease(id, now()),
    activeLeases() {
      const ts = now();
      const active = new Map<string, CanvasLease>();
      for (const [id, lease] of leases) {
        if (lease.expiresAt > ts) active.set(id, lease);
        else leases.delete(id);
      }
      return active;
    },
    transact(actorId, ops, txOptions) {
      const res = runOps(actorId, ops, txOptions);
      if (res.conflicts.length > 0) return { ok: false, applied: 0, conflicts: res.conflicts };
      if (res.inverse.length > 0) {
        pushStack(undoStacks, actorId, res.inverse);
        redoStacks.set(actorId, []);
      }
      return {
        ok: true,
        applied: res.applied,
        conflicts: [],
        ...(res.notifiedHolders !== undefined ? { notifiedHolders: res.notifiedHolders } : {}),
      };
    },
    undo: (actorId) => stepHistory(actorId, undoStacks, redoStacks),
    selectiveUndo(actorId) {
      const stack = undoStacks.get(actorId);
      const tx = stack?.pop();
      if (tx === undefined) return { ok: false, reverted: 0, skipped: [] };
      const leaseConflicts = findConflicts(actorId, tx.map((entry) => opId(entry.op)), now());
      if (leaseConflicts.length > 0) {
        stack!.push(tx);
        return { ok: false, reverted: 0, skipped: [] };
      }
      const skipped: { readonly id: string; readonly field?: string | undefined }[] = [];
      const redoEntries: HistoryEntry[] = [];
      let reverted = 0;
      for (const entry of tx) {
        const op = entry.op;
        if (op.op === "set") {
          const el = document.get(op.id);
          if (el === undefined || !Object.is(readField(el, op.field), entry.written)) {
            skipped.push({ id: op.id, field: op.field });
            continue;
          }
          document.set(op.id, op.field, op.value);
          redoEntries.push({ op: { op: "set", id: op.id, field: op.field, value: entry.written }, written: op.value });
          reverted += 1;
        } else if (op.op === "delete") {
          const cur = document.get(op.id);
          if (cur === undefined) {
            skipped.push({ id: op.id });
            continue;
          }
          document.delete(op.id);
          redoEntries.push({ op: { op: "insert", element: cur } });
          reverted += 1;
        } else {
          if (document.has(op.element.id)) {
            skipped.push({ id: op.element.id });
            continue;
          }
          document.insert(op.element);
          redoEntries.push({ op: { op: "delete", id: op.element.id } });
          reverted += 1;
        }
      }
      redoEntries.reverse();
      if (redoEntries.length > 0) pushStack(redoStacks, actorId, redoEntries);
      return { ok: true, reverted, skipped };
    },
    redo: (actorId) => stepHistory(actorId, redoStacks, undoStacks),
    queryRegion(rect, queryOpts) {
      const limit = Math.max(1, Math.floor(queryOpts?.limit ?? 50));
      const items: Array<{ readonly id: string; readonly bounds: Rect; readonly order: string; readonly label?: string | undefined }> = [];
      let total = 0;
      for (const element of document.list(rect)) {
        if (queryOpts?.filter !== undefined && !queryOpts.filter(element)) continue;
        total += 1;
        if (items.length < limit) {
          const label = options.describe?.(element);
          items.push({ id: element.id, bounds: element.bounds, order: element.order, ...(label !== undefined ? { label } : {}) });
        }
      }
      return { total, truncated: total > items.length, items };
    },
  };
}

/**
 * One agent tool: core's `AgentToolSpec`, declared structurally so a host passes
 * these straight to `createAgent().registerTools` without this package importing core.
 */
export interface CanvasAgentTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly annotations?: Record<string, boolean>;
  readonly execute?: (input: Record<string, unknown>, context?: { readonly signal?: AbortSignal }) => unknown;
}

const READ_HINT = { readOnlyHint: true, untrustedContentHint: true };
const WRITE_HINT = { consequentialHint: true, untrustedContentHint: true };

/** Creates WebMCP-compatible agent tool descriptors bound to a canvas session and optional collaboration hub. */
export function canvasAgentTools<T extends CanvasElement>(
  session: CanvasSession<T>,
  collab?: { readonly hub: CanvasCollabHub<T>; readonly actorId: string },
): readonly CanvasAgentTool[] {
  const def = (
    name: string,
    description: string,
    inputSchema: Record<string, unknown>,
    annotations: Record<string, boolean>,
    execute: NonNullable<CanvasAgentTool["execute"]>,
  ): CanvasAgentTool => ({ name, description, inputSchema, annotations, execute });

  const baseTools: CanvasAgentTool[] = [
    def(
      "canvas_outline",
      "Returns the canvas element tree in reading order and selected ids.",
      { type: "object", properties: {} },
      READ_HINT,
      () => ({ selection: session.selection.ids(), outline: session.outline() }),
    ),
    def(
      "canvas_act",
      "Runs align, distribute, arrange, duplicate, group, ungroup, useTool, or deleteSelection.",
      {
        type: "object",
        properties: {
          action: { type: "string", enum: ["align", "distribute", "arrange", "duplicate", "group", "ungroup", "useTool", "deleteSelection"] },
          mode: { type: "string" },
          axis: { type: "string", enum: ["x", "y"] },
          tool: { type: "string" },
        },
        required: ["action"],
      },
      WRITE_HINT,
      (input) => {
        const kind = String(input.action ?? "");
        if (kind === "align") return { ok: session.align(input.mode as AlignMode) };
        if (kind === "distribute") return { ok: session.distribute(input.axis as "x" | "y") };
        if (kind === "arrange") return { ok: session.arrange(input.mode as ArrangeMode) };
        if (kind === "duplicate") return { ok: true, ids: session.duplicate() };
        if (kind === "group") return { ok: session.group() };
        if (kind === "ungroup") return { ok: session.ungroup() };
        if (kind === "useTool") {
          session.tools.use(String(input.tool ?? ""));
          return { ok: true, tool: session.tools.current() };
        }
        if (kind === "deleteSelection") {
          return { ok: session.keyDown({ key: "Delete", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false }) };
        }
        return { ok: false, reason: "unknown-action" };
      },
    ),
  ];
  if (collab === undefined) return baseTools;
  const { hub, actorId } = collab;
  return [
    ...baseTools,
    def(
      "canvas_query_region",
      "Queries a bounded rect (defaults to viewport) capped for agent context.",
      { type: "object", properties: { rect: { type: "object" }, limit: { type: "number" } } },
      READ_HINT,
      (input) =>
        hub.queryRegion(
          (input.rect as Rect | undefined) ?? session.engine.window(),
          typeof input.limit === "number" ? { limit: input.limit } : undefined,
        ),
    ),
    def(
      "canvas_lease",
      "Acquires or releases temporary exclusive leases for this actor.",
      { type: "object", properties: { action: { type: "string", enum: ["acquire", "release"] }, ids: { type: "array" }, ttlMs: { type: "number" } }, required: ["action"] },
      WRITE_HINT,
      (input) => {
        const ids = Array.isArray(input.ids) ? input.ids.map(String) : undefined;
        if (input.action === "acquire") {
          return hub.acquireLease(actorId, ids ?? [], typeof input.ttlMs === "number" ? input.ttlMs : undefined);
        }
        hub.releaseLease(actorId, ids);
        return { ok: true };
      },
    ),
    def(
      "canvas_batch_edit",
      "Applies atomic element ops as this actor without touching human selection.",
      { type: "object", properties: { ops: { type: "array" } }, required: ["ops"] },
      WRITE_HINT,
      (input) => hub.transact(actorId, (Array.isArray(input.ops) ? input.ops : []) as readonly CanvasCollabOp<T>[]),
    ),
    def(
      "canvas_actor_undo",
      "Undoes or redoes this actor's last transaction.",
      { type: "object", properties: { direction: { type: "string", enum: ["undo", "redo"] } } },
      WRITE_HINT,
      (input) => ({ ok: input.direction === "redo" ? hub.redo(actorId) : hub.undo(actorId) }),
    ),
  ];
}
