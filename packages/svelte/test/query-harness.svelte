<script lang="ts">
  import type { QueryClient } from "@bevelo/query";
  import {
    createInfiniteQuery,
    createMutation,
    createQueries,
    createQuery,
    getQueryClient,
    setQueryClient,
    useIsFetching,
    useIsMutating,
  } from "../src/query.svelte.js";

  let {
    client,
    fetcher,
  }: {
    client: QueryClient;
    fetcher: (id: number) => Promise<string>;
  } = $props();

  // svelte-ignore state_referenced_locally
  setQueryClient(client);
  const resolved = getQueryClient();
  if (resolved !== client) throw new Error("client context mismatch");

  let id = $state(1);

  const item = createQuery(() => ({
    queryKey: ["svelte-item", id] as const,
    queryFn: () => fetcher(id),
  }));

  const inf = createInfiniteQuery(() => ({
    queryKey: ["svelte-inf"],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => `sv-${pageParam}`,
    getNextPageParam: (_l, _a, p) => (p < 2 ? p + 1 : undefined),
  }));

  const sum = createQueries(() => ({
    queries: [
      { queryKey: ["sv", 1], queryFn: async () => 2 },
      { queryKey: ["sv", 2], queryFn: async () => 8 },
    ],
    combine: (results) => results.reduce((acc, r) => acc + (Number(r.data) || 0), 0),
  }));

  const mut = createMutation(() => ({
    mutationFn: async (v: string) => `saved:${v}`,
  }));

  const fetching = useIsFetching();
  const mutating = useIsMutating();
</script>

<div>
  <span data-item>{item.data ?? "loading"}</span>
  <span data-pages>{(inf.data?.pages ?? []).join(",")}</span>
  <span data-sum>{String(sum.current)}</span>
  <span data-mut>{mut.data ?? "idle"}</span>
  <span data-counts>{`${fetching.current}:${mutating.current}`}</span>
  <button data-switch onclick={() => (id = 2)}>switch</button>
  <button data-more onclick={() => void inf.fetchNextPage()}>more</button>
  <button data-run onclick={() => mut.mutate("svelte")}>run</button>
</div>
