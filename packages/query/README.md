# @bevelo/query

Framework-free async server-state cache with deterministic key serialization, request deduplication, exponential retries, structural sharing, infinite pagination, streaming queries, SSR dehydration/hydration, local persistence, and cross-tab BroadcastChannel synchronization.

The pure cache math and state machines live in `@bevelo/query/core`. The live entry binds caches, watchers, task cancellation, focus/online drivers, persistence (`@bevelo/query/persist`), and cross-tab sync (`@bevelo/query/broadcast`).

## Install

```sh
pnpm add @bevelo/query
```

## Usage

```ts
import { createQueryClient, createQueryWatcher, createMutationWatcher } from "@bevelo/query";

const queryClient = createQueryClient({
  defaultOptions: { queries: { staleTime: 30_000, gcTime: 5 * 60_000 } },
});

const watcher = createQueryWatcher(queryClient, {
  queryKey: ["project", { id: "p1" }],
  queryFn: ({ signal }) => fetch("/api/projects/p1", { signal }).then((r) => r.json()),
});

const stop = watcher.subscribe(() => {
  const snap = watcher.get();
  if (snap.isSuccess) console.log(snap.data);
});

const rename = createMutationWatcher(queryClient, {
  mutationFn: (name: string) => fetch("/api/projects/p1", { method: "PATCH", body: JSON.stringify({ name }) }),
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ["project"] }),
});

await rename.get().mutateAsync("Workspace A");
stop();
```

### Pure core, persistence, and cross-tab sync

```ts
import { packCache, keepEqual, querySpec, serializeKey } from "@bevelo/query/core";
import { createStoragePersister, persistQueryClient } from "@bevelo/query/persist";
import { syncQueryClientAcrossTabs } from "@bevelo/query/broadcast";

const spec = querySpec({ queryKey: ["notes", { tag: "design" }], staleTime: 10_000 });
const keyHash = serializeKey(spec.queryKey);
const nextData = keepEqual(prevData, incomingData);

const persister = createStoragePersister({ storage: window.localStorage });
const persistence = persistQueryClient({ queryClient, persister, maxAge: 86_400_000 });
const stopSync = syncQueryClientAcrossTabs({ queryClient });
```

## Subpath entries

Each feature can be imported on its own, so a `useQuery` consumer does not pay for infinite queries or mutations:

| Entry | Contents |
| --- | --- |
| `@bevelo/query` | The whole live surface |
| `@bevelo/query/core` | Pure key, policy, state, and hydration math; no DOM, no timers |
| `@bevelo/query/query` | `QueryCoreClient`, `createQueryCoreClient`, `createQueryWatcher`, `QueryObserver`, `QueryEntry`, `QueryCache` |
| `@bevelo/query/infinite` | `createInfiniteBehavior`, `createInfiniteWatcher`, `InfiniteQueryObserver` |
| `@bevelo/query/mutations` | `createMutationWatcher`, `MutationObserver`, `MutationEntry`, `MutationCache` |
| `@bevelo/query/queries` | `createQueriesWatcher`, `QueriesObserver` |
| `@bevelo/query/stream` | `streamedQuery` |
| `@bevelo/query/cache` | Both caches and entries without the observers |
| `@bevelo/query/persist` | `createStoragePersister`, `persistQueryClient` |
| `@bevelo/query/broadcast` | `syncQueryClientAcrossTabs` |

## Framework adapters

| Package | Exports |
| --- | --- |
| `@bevelo/react/query-basic` | `QueryCoreClient`, `createQueryCoreClient`, `QueryClientProvider`, `useQuery`, `useSuspenseQuery`, `queryOptions` |
| `@bevelo/react/query` | `QueryClientProvider`, `useQuery`, `useSuspenseQuery`, `useInfiniteQuery`, `useQueries`, `useMutation`, `HydrationBoundary`, `QueryErrorResetBoundary` |
| `@bevelo/vue/query` | `VueQueryPlugin`, `provideQueryClient`, `useQuery`, `useInfiniteQuery`, `useQueries`, `useMutation` |
| `@bevelo/solid/query` | `QueryClientProvider`, `createQuery`, `createInfiniteQuery`, `createQueries`, `createMutation` |
| `@bevelo/svelte/query` | `setQueryClient`, `createQuery`, `createInfiniteQuery`, `createQueries`, `createMutation` |
| `@bevelo/web/query` | `provideQueryClient`, `createQueryController`, `createInfiniteQueryController`, `createQueriesController`, `createMutationController` |

## Stability

All modules in `@bevelo/query` are currently `@experimental`.

## Docs

See [the query page](https://github.com/bevelo/bevelo/blob/main/apps/docs/src/content/docs/core/query.mdx) in the Bevelo docs.
