import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualClock } from "@bevelo/query";
import {
  QueryClient,
  createInfiniteQueryController,
  createMutationController,
  createQueriesController,
  createQueryController,
  keepPreviousData,
  provideQueryClient,
  queryOptions,
  resolveQueryClient,
} from "../src/query";

afterEach(() => {
  document.body.innerHTML = "";
});

const flush = async (): Promise<void> => {
  await new Promise((r) => setTimeout(r, 15));
};

describe("@bevelo/web query adapter", () => {
  it("resolves ancestor QueryClient over DOM event context and runs query controllers", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });
    const providerEl = document.createElement("div");
    const childEl = document.createElement("div");
    providerEl.append(childEl);
    document.body.append(providerEl);

    const stopProviding = provideQueryClient(providerEl, client);
    expect(resolveQueryClient(childEl)).toBe(client);

    const fetcher = vi.fn(async (id: number) => `web-${id}`);
    const updates: (string | undefined)[] = [];
    const webKey = (id: number) => ["web", id] as const;
    const ctrl = createQueryController(
      childEl,
      queryOptions({ queryKey: webKey(1), placeholderData: keepPreviousData, queryFn: () => fetcher(1) }),
      (snap) => updates.push(snap.data),
    );

    ctrl.connect();
    await flush();
    expect(ctrl.snapshot.data).toBe("web-1");
    expect(ctrl.snapshot.fetchStatus).toBe("idle");
    expect(updates).toContain("web-1");

    ctrl.update({ queryKey: webKey(2), queryFn: () => fetcher(2) });
    await flush();
    expect(ctrl.snapshot.data).toBe("web-2");
    expect(fetcher).toHaveBeenCalledTimes(2);

    ctrl.disconnect();
    expect(client.getQueryCache().findAll({ type: "active" }).length).toBe(0);
    stopProviding();
  });

  it("supports infinite, parallel queries, and mutation controllers", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });
    const host = document.createElement("div");
    document.body.append(host);
    const stop = provideQueryClient(host, client);

    const inf = createInfiniteQueryController(
      host,
      {
        queryKey: ["web-inf"],
        initialPageParam: 1,
        queryFn: async ({ pageParam }) => `wp-${pageParam}`,
        getNextPageParam: (_l, _a, last) => (last < 2 ? last + 1 : undefined),
      },
      () => undefined,
    );
    inf.connect();
    await flush();
    expect(inf.snapshot.data?.pages).toEqual(["wp-1"]);
    await inf.fetchNextPage();
    expect(inf.snapshot.data?.pages).toEqual(["wp-1", "wp-2"]);
    inf.disconnect();

    const sum = createQueriesController(
      host,
      [
        { queryKey: ["wq", 1], queryFn: async () => 4 },
        { queryKey: ["wq", 2], queryFn: async () => 6 },
      ],
      () => undefined,
      (items) => items.reduce((a, b) => a + (Number(b.data) || 0), 0),
    );
    sum.connect();
    await flush();
    expect(sum.snapshot).toBe(10);
    sum.disconnect();

    const mut = createMutationController(
      host,
      { mutationFn: async (v: string) => `ok:${v}` },
      () => undefined,
    );
    mut.connect();
    const res = await mut.mutateAsync("web");
    expect(res).toBe("ok:web");
    expect(mut.snapshot.isSuccess).toBe(true);
    mut.disconnect();

    stop();
  });
});
