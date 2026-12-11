import { describe, expect, it } from "vite-plus/test";
import {
  clampPages,
  computeBackoffMs,
  deriveMutationCacheSnapshot,
  infiniteQuerySpec,
  initialMutationState,
  initialQueryState,
  isEntryStale,
  keepEqual,
  keepPrevious,
  keyStartsWith,
  matchesMutationFilter,
  matchesQueryFilter,
  mutationSpec,
  packCache,
  querySpec,
  reduceMutationState,
  reduceQueryState,
  resolveNetworkAction,
  selectHydrateQueries,
  serializeKey,
  shouldRetryAttempt,
  skipToken,
} from "../src/pure/index";

describe("query-core pure keys & filters", () => {
  it("serializes keys deterministically regardless of plain object key order", () => {
    const a = serializeKey(["users", { page: 1, filter: { role: "admin", active: true } }]);
    const b = serializeKey(["users", { filter: { active: true, role: "admin" }, page: 1 }]);
    expect(a).toBe(b);
  });

  it("matches prefix keys structurally", () => {
    expect(keyStartsWith(["todos", { status: "open", owner: "milo" }, 1], ["todos", { status: "open" }])).toBe(true);
    expect(keyStartsWith(["todos", { status: "open" }], ["todos", { status: "done" }])).toBe(false);
    expect(keyStartsWith(["todos"], ["todos", 1])).toBe(false);
  });

  it("evaluates query filters across exact, type, stale, phase, and predicate", () => {
    const freshState = initialQueryState({ data: [1], dataUpdatedAt: 1000, status: "success" });
    const record = {
      queryKey: ["posts", { tag: "ts", page: 2 }],
      queryHash: serializeKey(["posts", { tag: "ts", page: 2 }]),
      state: freshState,
      staleTime: 500,
      observerCount: 1,
    };
    expect(matchesQueryFilter(record, { queryKey: ["posts"], stale: false, type: "active" }, 1200)).toBe(true);
    expect(matchesQueryFilter(record, { queryKey: ["posts"], exact: true }, 1200)).toBe(false);
    expect(matchesQueryFilter(record, { queryKey: ["posts"], stale: true }, 1600)).toBe(true);
    expect(matchesQueryFilter(record, { type: "inactive" }, 1200)).toBe(false);
    expect(matchesQueryFilter(record, { fetchPhase: "fetching" }, 1200)).toBe(false);
  });

  it("evaluates mutation filters", () => {
    const state = reduceMutationState(initialMutationState<string, Error, number, unknown>(), {
      type: "pending",
      variables: 42,
      context: undefined,
      submittedAt: 100,
    });
    expect(
      matchesMutationFilter(
        { mutationKey: ["save", { id: 1 }], state },
        { mutationKey: ["save"], status: "pending" },
      ),
    ).toBe(true);
    expect(
      matchesMutationFilter(
        { mutationKey: ["save", { id: 1 }], state },
        { mutationKey: ["save"], exact: true },
      ),
    ).toBe(false);
  });

  it("derives cache mutation snapshots without observer commands", () => {
    const pending = reduceMutationState(initialMutationState<string, Error, number, unknown>(), {
      type: "pending",
      variables: 42,
      context: undefined,
      submittedAt: 100,
    });
    const pendingSnapshot = deriveMutationCacheSnapshot(pending);
    expect(pendingSnapshot).toMatchObject({
      status: "pending",
      variables: 42,
      data: undefined,
      error: null,
      isPending: true,
      isSuccess: false,
    });
    expect("mutate" in pendingSnapshot).toBe(false);
    expect("mutateAsync" in pendingSnapshot).toBe(false);
    expect("reset" in pendingSnapshot).toBe(false);

    const successSnapshot = deriveMutationCacheSnapshot(reduceMutationState(pending, { type: "success", data: "saved" }));
    expect(successSnapshot).toMatchObject({ status: "success", data: "saved", isSuccess: true });
  });
});

describe("structural sharing", () => {
  it("reuses unchanged references across deep updates", () => {
    const prev = {
      user: { name: "Ada", roles: ["admin"] },
      items: [{ id: 1, count: 2 }, { id: 2, count: 5 }],
    };
    const nextSame = {
      user: { name: "Ada", roles: ["admin"] },
      items: [{ id: 1, count: 2 }, { id: 2, count: 5 }],
    };
    expect(keepEqual(prev, nextSame)).toBe(prev);

    const nextChanged = {
      user: { name: "Ada", roles: ["admin"] },
      items: [{ id: 1, count: 2 }, { id: 2, count: 6 }],
    };
    const merged = keepEqual(prev, nextChanged);
    expect(merged).not.toBe(prev);
    expect(merged.user).toBe(prev.user);
    expect(merged.items[0]).toBe(prev.items[0]);
    expect(merged.items[1]).not.toBe(prev.items[1]);
  });
});

describe("policy & pagination math", () => {
  it("computes staleness for zero, fixed, function, static, and invalidated entries", () => {
    const s = initialQueryState({ data: "ok", dataUpdatedAt: 1000, status: "success" });
    expect(isEntryStale(s, 0, 1000)).toBe(true);
    expect(isEntryStale(s, 500, 1200)).toBe(false);
    expect(isEntryStale(s, 500, 1500)).toBe(true);
    expect(isEntryStale(s, "static", 999_999)).toBe(false);
    expect(isEntryStale(reduceQueryState(s, { type: "invalidate" }), "static", 1001)).toBe(true);
  });

  it("handles retry counts, exponential backoff, and network policies", () => {
    expect(shouldRetryAttempt(undefined, 1, new Error(), true)).toBe(false);
    expect(shouldRetryAttempt(undefined, 3, new Error(), false)).toBe(true);
    expect(shouldRetryAttempt(undefined, 4, new Error(), false)).toBe(false);
    expect(shouldRetryAttempt(2, 2, new Error(), false)).toBe(true);
    expect(computeBackoffMs(undefined, 0, new Error())).toBe(1000);
    expect(computeBackoffMs(undefined, 10, new Error())).toBe(30_000);
    expect(resolveNetworkAction("online", false, false)).toBe("pause");
    expect(resolveNetworkAction("always", false, false)).toBe("run");
    expect(resolveNetworkAction("offline-first", false, false)).toBe("run");
    expect(resolveNetworkAction("offline-first", false, true)).toBe("pause");
  });

  it("clamps infinite pages forward and backward under maxPages", () => {
    const data = { pages: ["p1", "p2", "p3", "p4"], pageParams: [1, 2, 3, 4] };
    expect(clampPages(data, 2, "forward")).toEqual({ pages: ["p3", "p4"], pageParams: [3, 4] });
    expect(clampPages(data, 2, "backward")).toEqual({ pages: ["p1", "p2"], pageParams: [1, 2] });
  });

  it("provides typed spec helpers and hydration round-trips", () => {
    const q = querySpec({ queryKey: ["item", 1] as const, queryFn: async () => ({ id: 1 }) });
    const inf = infiniteQuerySpec({
      queryKey: ["feed"] as const,
      initialPageParam: 0,
      getNextPageParam: () => undefined,
    });
    const mut = mutationSpec({ mutationFn: async (n: number) => n + 1 });
    expect(q.queryKey).toEqual(["item", 1]);
    expect(inf.initialPageParam).toBe(0);
    expect(typeof mut.mutationFn).toBe("function");
    expect(keepPrevious("a")).toBe("a");
    expect(typeof skipToken).toBe("symbol");

    const s = initialQueryState({ data: { v: 1 }, dataUpdatedAt: 200, status: "success" });
    const packed = packCache(
      [{ queryHash: serializeKey(["k"]), queryKey: ["k"], state: s }],
      [],
    );
    expect(packed.queries).toHaveLength(1);
    expect(selectHydrateQueries(packed, () => 250)).toHaveLength(0);
    expect(selectHydrateQueries(packed, () => 100)).toHaveLength(1);
  });
});
