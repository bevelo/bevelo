<script lang="ts">
  import type { QueryClient } from "@bevelo/query";
  import { createManualFrameLoop } from "@bevelo/runtime";
  import { boardZones } from "@bevelo/dnd/dom";
  import {
    createInfiniteQuery,
    createMutation,
    createQueries,
    createQuery,
    setQueryClient,
    useIsFetching,
    useIsMutating,
  } from "../src/query.svelte.js";
  import { useAsyncOptions } from "../src/async-options.svelte.js";
  import type { AsyncOptionsAnswer, AsyncOptionsContext } from "../src/async-options.svelte.js";
  import { useDnd, useDragItem, useDragOverlay, useDragState } from "../src/dnd.svelte.js";

  let {
    client,
    fetcher,
    asyncLoad,
  }: {
    client: QueryClient;
    fetcher: (id: number) => Promise<string>;
    asyncLoad: (q: string, ctx: AsyncOptionsContext) => Promise<AsyncOptionsAnswer<string>>;
  } = $props();

  // svelte-ignore state_referenced_locally
  setQueryClient(client);

  let id = $state(1);

  const q = createQuery(() => ({
    queryKey: ["cov-q", id] as const,
    queryFn: () => fetcher(id),
    retry: false,
  }));

  const inf = createInfiniteQuery(() => ({
    queryKey: ["cov-inf"] as const,
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => `p-${pageParam}`,
    getNextPageParam: (_l, _a, p) => (p < 3 ? p + 1 : undefined),
    getPreviousPageParam: (_f, _a, p) => (p > 1 ? p - 1 : undefined),
  }));

  const qs = createQueries(() => ({
    queries: [{ queryKey: ["cov-sub", 1], queryFn: async () => "sub" }],
  }));

  const mut = createMutation(() => ({
    mutationFn: async (v: string) => {
      if (v === "fail") throw new Error("boom");
      return `ok:${v}`;
    },
  }));

  const fetching = useIsFetching(() => ({ queryKey: ["cov-q"] }));
  const mutating = useIsMutating(() => ({ mutationKey: undefined }));

  const opts = useAsyncOptions(asyncLoad, { immediate: true, debounceMs: 5, query: "init" });

  const dnd = useDnd(() => ({
    plugins: [boardZones()],
    frame: createManualFrameLoop(),
    onDrop: () => {},
  }));
  const dndPhase = useDragState(dnd, (s) => s.phase);
  const dndOverlay = useDragOverlay(dnd);
  const dndItem = useDragItem(dnd, () => "k1", () => ({ disabled: false }));
</script>

<div>
  <span data-q-flags>{`${q.status}:${q.fetchPhase}:${q.isPending}:${q.isLoading}:${q.isError}:${q.isSuccess}:${q.isFetching}:${q.isPaused}:${q.isStale}:${q.isPlaceholderData}:${q.failureCount}:${q.error?.message ?? "none"}`}</span>
  <span data-inf-flags>{`${inf.data?.pages.join(",") ?? ""}:${inf.status}:${inf.fetchPhase}:${inf.isPending}:${inf.isLoading}:${inf.isError}:${inf.isSuccess}:${inf.isFetching}:${inf.isPaused}:${inf.isStale}:${inf.isPlaceholderData}:${inf.failureCount}:${inf.error?.message ?? "none"}:${inf.hasNextPage}:${inf.hasPreviousPage}:${inf.isFetchingNextPage}:${inf.isFetchingPreviousPage}`}</span>
  <span data-qs>{String(qs.current[0]?.data ?? "")}</span>
  <span data-mut-flags>{`${mut.data ?? ""}:${mut.error?.message ?? "none"}:${mut.status}:${mut.isIdle}:${mut.isPending}:${mut.isError}:${mut.isSuccess}:${mut.variables ?? ""}`}</span>
  <span data-counts>{`${fetching.current}:${mutating.current}`}</span>
  <span data-async>{`${opts.status}:${opts.items.join(",")}:${opts.hasMore}:${opts.query}:${opts.error instanceof Error ? opts.error.message : String(opts.error ?? "none")}`}</span>
  <span data-dnd-meta>{`${dndPhase.current}:${String(dndOverlay.source)}:${String(dndOverlay.operation)}:${dndItem.dragging}`}</span>
  <div data-overlay {@attach dndOverlay.attach}></div>
  <div data-item {@attach dndItem.attach}>
    <button data-handle {@attach dndItem.handle}>drag</button>
  </div>
  <button data-q-refetch onclick={() => void q.refetch()}>q-refetch</button>
  <button data-inf-prev onclick={() => void inf.fetchPreviousPage()}>inf-prev</button>
  <button data-inf-refetch onclick={() => void inf.refetch()}>inf-refetch</button>
  <button data-mut-async onclick={() => void mut.mutateAsync("hi").catch(() => {})}>mut-async</button>
  <button data-mut-fail onclick={() => mut.mutate("fail")}>mut-fail</button>
  <button data-mut-reset onclick={() => mut.reset()}>mut-reset</button>
  <button data-async-q onclick={() => opts.setQuery("more")}>async-q</button>
  <button data-async-reload onclick={() => opts.reload()}>async-reload</button>
  <button data-async-more onclick={() => opts.loadMore()}>async-more</button>
  <button data-async-dispose onclick={() => opts.dispose()}>async-dispose</button>
  <button data-switch onclick={() => (id = 2)}>switch</button>
</div>
