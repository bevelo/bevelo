import { describe, expect, it } from "vite-plus/test";
import {
  initialMutationState,
  initialQueryState,
  keepEqual,
  QueryClient,
  reduceMutationState,
  reduceQueryState,
  serializeKey,
  type QueryAction,
  type QueryEntryState,
} from "../src/live/index";
import type { MutationAction } from "../src/pure/state";
import type { MutationEntryState } from "../src/pure/types";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";

describe("query state machine & cache invariants", () => {
  it("bounded BFS model check of reduceQueryState maintains coherent status/fetchPhase invariants", () => {
    const actions: readonly QueryAction<number, string>[] = [
      { type: "fetch", meta: null },
      { type: "pause" },
      { type: "continue" },
      { type: "fail", error: "transient" },
      { type: "success", data: 10, updatedAt: 100, structuralSharing: true },
      { type: "error", error: "fatal", updatedAt: 200 },
      { type: "invalidate" },
      { type: "setData", data: 20, updatedAt: 300, structuralSharing: true },
      { type: "cancel" },
    ];

    const key = (s: QueryEntryState<number, string>) =>
      `${s.status}|${s.fetchPhase}|${s.data ?? "u"}|${s.error ?? "n"}|${s.invalidated}|${s.dataUpdateCount}|${s.errorUpdateCount}|${s.fetchFailureCount}`;

    const res = exploreModel<QueryEntryState<number, string>, QueryAction<number, string>>({
      initial: () => initialQueryState<number, string>(),
      key,
      maxDepth: 4,
      maxStates: 1000,
      actions: () => actions,
      step: (s, a) => reduceQueryState(s, a),
      invariants: [
        {
          name: "success state never keeps stale error and has non-zero dataUpdateCount",
          check: (s) => s.status !== "success" || (s.error === null && s.dataUpdateCount >= 1),
        },
        {
          name: "paused fetchPhase is only reachable via fetch -> pause (never directly from idle)",
          check: (next, prev, action) => {
            if (!prev || !action) return next.fetchPhase === "idle";
            if (prev.fetchPhase === "idle" && next.fetchPhase === "paused") return "entered paused directly from idle";
            return true;
          },
        },
        {
          name: "error status implies non-null error and errorUpdateCount >= 1",
          check: (s) => s.status !== "error" || (s.error !== null && s.errorUpdateCount >= 1),
        },
        {
          name: "counters are monotonically non-decreasing across non-cancel transitions",
          check: (next, prev, action) => {
            if (!prev || !action || action.type === "cancel") return true;
            return next.dataUpdateCount >= prev.dataUpdateCount && next.errorUpdateCount >= prev.errorUpdateCount;
          },
        },
      ],
    });

    expect(res.ok, res.ok ? "" : `${res.violation}: ${res.detail}`).toBe(true);
    expect(res.statesExplored).toBeGreaterThan(20);
  });

  it("bounded BFS model check of reduceMutationState maintains status/isPaused coherence", () => {
    const actions: readonly MutationAction<number, string, number, string>[] = [
      { type: "pending", variables: 1, context: "ctx", submittedAt: 50 },
      { type: "pause" },
      { type: "continue" },
      { type: "fail", error: "retry" },
      { type: "success", data: 42 },
      { type: "error", error: "boom" },
    ];

    const res = exploreModel<MutationEntryState<number, string, number, string>, MutationAction<number, string, number, string>>({
      initial: () => initialMutationState<number, string, number, string>(),
      key: (s) => `${s.status}|${s.isPaused}|${s.failureCount}|${s.data ?? "u"}|${s.error ?? "n"}`,
      maxDepth: 5,
      maxStates: 600,
      actions: () => actions,
      step: (s, a) => reduceMutationState(s, a),
      invariants: [
        {
          name: "non-pending mutation never becomes paused",
          check: (s) => s.status === "pending" || s.isPaused === false,
        },
        {
          name: "success resets failureCount and clears error",
          check: (s) => s.status !== "success" || (s.failureCount === 0 && s.error === null && s.data !== undefined),
        },
        {
          name: "error clears data and holds non-null error",
          check: (s) => s.status !== "error" || (s.data === undefined && s.error !== null && s.failureCount >= 1),
        },
      ],
    });

    expect(res.ok, res.ok ? "" : `${res.violation}: ${res.detail}`).toBe(true);
  });

  it("keepEqual preserves deep equality with next and keeps reference iff deeply identical", () => {
    const leafGen = gen.oneOf(gen.int(-10, 10), gen.bool(), gen.constant(null), gen.pick(["a", "b"]));
    const nestedGen = gen.record({
      id: gen.int(1, 5),
      tags: gen.array(gen.pick(["x", "y", "z"]), 0, 4),
      meta: gen.record({ ok: gen.bool(), count: leafGen }),
    });

    forall(gen.record({ a: nestedGen, b: nestedGen }), ({ a, b }) => {
      const aClone = structuredClone(a);
      expect(keepEqual(a, aClone)).toBe(a);
      const merged = keepEqual(a, b);
      expect(merged).toEqual(b);
      if (JSON.stringify(a) === JSON.stringify(b)) {
        expect(merged).toBe(a);
      }
    });
  });

  it("serializeKey is invariant under plain-object property insertion order", () => {
    const permGen = gen.pick([
      ["alpha", "beta", "gamma", "delta"],
      ["delta", "gamma", "beta", "alpha"],
      ["beta", "delta", "alpha", "gamma"],
      ["gamma", "alpha", "delta", "beta"],
    ]);
    forall(gen.record({ keys: permGen, vals: gen.array(gen.int(0, 9), 4, 4) }), ({ keys, vals }) => {
      const forward: Record<string, number> = {};
      const reverse: Record<string, number> = {};
      for (let i = 0; i < keys.length; i += 1) {
        forward[keys[i]!] = vals[i]!;
      }
      for (let i = keys.length - 1; i >= 0; i -= 1) {
        reverse[keys[i]!] = vals[i]!;
      }
      expect(serializeKey(["k", forward])).toBe(serializeKey(["k", reverse]));
    });
  });

  it("scoped mutations serialize execution so concurrency within one scope never exceeds 1", async () => {
    const client = new QueryClient();
    let active = 0;
    let maxActive = 0;
    const order: number[] = [];

    const tasks = Array.from({ length: 8 }, (_, idx) => {
      const watcher = client.watchMutation({
        scope: { id: "serial-scope" },
        mutationFn: async (n: number) => {
          active += 1;
          if (active > maxActive) maxActive = active;
          await Promise.resolve();
          await Promise.resolve();
          order.push(n);
          active -= 1;
          return n * 2;
        },
      });
      return watcher.mutateAsync(idx);
    });

    const results = await Promise.all(tasks);
    expect(maxActive).toBe(1);
    expect(order).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(results).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    client.dispose();
  });

  it("dehydrate -> hydrate round-trips fresh entries without overwriting newer target entries", () => {
    const src = new QueryClient();
    src.setQueryData(["stale-src"], "old", { updatedAt: 100 });
    src.setQueryData(["fresh-src"], { n: 2 }, { updatedAt: 500 });

    const snap = src.dehydrate();
    const dst = new QueryClient();
    dst.setQueryData(["stale-src"], "newer-in-dst", { updatedAt: 200 });

    dst.hydrate(snap);
    expect(dst.getQueryData(["stale-src"])).toBe("newer-in-dst");
    expect(dst.getQueryData(["fresh-src"])).toEqual({ n: 2 });
    src.dispose();
    dst.dispose();
  });
});
