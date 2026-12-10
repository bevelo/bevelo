import { describe, expect, it } from "vite-plus/test";
import {
  createBatchScheduler,
  createDemandAbortHandle,
  createQueriesWatcher,
  dehydrate,
  hydrate,
  initialMutationState,
  initialQueryState,
  keepEqual,
  QueryClient,
  reduceMutationState,
  reduceQueryState,
  serializeKey,
  watchMutation,
  watchQuery,
  type QueryAction,
  type QueryEntryState,
  type QueryKey,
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
      const watcher = watchMutation(client, {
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

    const snap = dehydrate(src);
    const dst = new QueryClient();
    dst.setQueryData(["stale-src"], "newer-in-dst", { updatedAt: 200 });

    hydrate(dst, snap);
    expect(dst.getQueryData(["stale-src"])).toBe("newer-in-dst");
    expect(dst.getQueryData(["fresh-src"])).toEqual({ n: 2 });
    src.dispose();
    dst.dispose();
  });

  it("serializeKey fast path agrees byte-for-byte with reference recursive normalization", () => {
    const normalizeRef = (val: unknown): unknown => {
      if (val === null || typeof val !== "object") return val;
      if (Array.isArray(val)) return val.map(normalizeRef);
      const obj = val as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(obj).sort()) {
        out[k] = normalizeRef(obj[k]);
      }
      return out;
    };

    const specialStrings = [
      "",
      "users",
      'quote"here',
      "back\\slash",
      "line\nbreak",
      "tab\tchar",
      "ctrl\x00\x1f",
      "unicode-中文-🚀",
      "\ud800lone",
    ];
    const atomGen = gen.oneOf(
      gen.pick(specialStrings),
      gen.int(-50, 50),
      gen.pick([-0, 0, Number.NaN, Number.POSITIVE_INFINITY, 1.5]),
      gen.bool(),
      gen.constant(null),
      gen.constant(undefined),
    );
    const keyItemGen = gen.oneOf(
      atomGen,
      gen.record({ z: atomGen, a: atomGen, m: atomGen }),
      gen.array(atomGen, 0, 3),
    );

    forall(gen.array(keyItemGen, 1, 4), (rawKey) => {
      const key = rawKey as QueryKey;
      expect(serializeKey(key)).toBe(JSON.stringify(normalizeRef(key)));
    }, { runs: 250 });
  });

  it("createQueriesWatcher.update keeps unchanged child subscriptions alive with staleTime: 0", () => {
    const client = new QueryClient();
    let fetches = 0;
    const makeSpecs = () => [
      {
        queryKey: ["item", 1] as const,
        queryFn: async () => {
          fetches += 1;
          return `v-${fetches}`;
        },
        staleTime: 0,
      },
      {
        queryKey: ["item", 2] as const,
        queryFn: async () => {
          fetches += 1;
          return `w-${fetches}`;
        },
        staleTime: 0,
      },
    ];

    client.setQueryData(["item", 1], "seed-1", { updatedAt: 0 });
    client.setQueryData(["item", 2], "seed-2", { updatedAt: 0 });

    const watcher = createQueriesWatcher(client, makeSpecs());
    const unsub = watcher.subscribe(() => undefined);
    expect(fetches).toBe(2);

    // Repeating parent renders pass fresh spec arrays and should not re-subscribe or re-trigger fetches.
    for (let i = 0; i < 5; i += 1) {
      watcher.update(makeSpecs());
    }
    expect(fetches).toBe(2);

    unsub();
    watcher.dispose();
    client.dispose();
  });

  it("resetQueries refetches matched active queries concurrently", async () => {
    const client = new QueryClient();
    let inFlight = 0;
    let peak = 0;
    const gates: Array<() => void> = [];

    const specs = [0, 1, 2].map((idx) => ({
      queryKey: ["concurrent-reset", idx] as const,
      queryFn: () =>
        new Promise<number>((resolve) => {
          inFlight += 1;
          if (inFlight > peak) peak = inFlight;
          gates.push(() => {
            inFlight -= 1;
            resolve(idx);
          });
        }),
      staleTime: 60_000,
    }));

    const unsubs = specs.map((spec) => watchQuery(client, spec).subscribe(() => undefined));
    while (gates.length < 3) await Promise.resolve();
    while (gates.length > 0) gates.shift()!();
    await Promise.resolve();
    peak = 0;

    const resetPromise = client.resetQueries({ queryKey: ["concurrent-reset"] });
    await Promise.resolve();
    expect(peak).toBe(3);
    while (gates.length > 0) gates.shift()!();
    await resetPromise;

    for (const u of unsubs) u();
    client.dispose();
  });

  it("setQueriesData and removeQueries notify cache listeners inside one outer batch", () => {
    const baseScheduler = createBatchScheduler();
    let depth = 0;
    let outerBatches = 0;
    const scheduler = {
      ...baseScheduler,
      batch<T>(fn: () => T): T {
        if (depth === 0) outerBatches += 1;
        depth += 1;
        try {
          return baseScheduler.batch(fn);
        } finally {
          depth -= 1;
        }
      },
    };
    const client = new QueryClient({ scheduler });
    client.setQueryData(["batch-q", 1], 1);
    client.setQueryData(["batch-q", 2], 2);
    client.setQueryData(["batch-q", 3], 3);
    outerBatches = 0;

    const events: string[] = [];
    const unsub = client.getQueryCache().subscribe((e) => events.push(e.type));

    client.setQueriesData<number>({ queryKey: ["batch-q"] }, (n) => (n ?? 0) + 10);
    expect(outerBatches).toBe(1);
    expect(events).toEqual(["updated", "updated", "updated"]);
    expect(client.getQueryData(["batch-q", 2])).toBe(12);

    client.removeQueries({ queryKey: ["batch-q"] });
    expect(outerBatches).toBe(2);
    expect(client.getQueryCache().getAll()).toHaveLength(0);
    unsub();
    client.dispose();
  });

  it("createDemandAbortHandle stays lazy until .signal is read and honors prior abort(reason)", () => {
    const handle = createDemandAbortHandle();
    expect(handle.wasConsumed()).toBe(false);
    handle.abort("cancelled-early");
    expect(handle.wasConsumed()).toBe(false);
    const signal = handle.consumeAwareTarget.signal;
    expect(handle.wasConsumed()).toBe(true);
    expect(signal.aborted).toBe(true);
    expect(signal.reason).toBe("cancelled-early");
  });
});
