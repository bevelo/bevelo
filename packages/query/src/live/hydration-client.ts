// Standalone cache dehydration and hydration helpers operating on a QueryClient.
import { packCache, selectHydrateQueries } from "../pure/hydration";
import type {
  DehydratedCache,
  DehydrateOptions,
  HydrateOptions,
  MutationEntryState,
  QueryEntryState,
} from "../pure/types";
import type { QueryClient } from "./client";

/** Extracts a serializable snapshot of queries and paused mutations from `client`. */
export function dehydrate(client: QueryClient, options?: DehydrateOptions): DehydratedCache {
  const queryCache = client.getQueryCache();
  const mutationCache = client.getMutationCache();
  return packCache(
    queryCache.getAll().map((e) => ({
      queryHash: e.queryHash,
      queryKey: e.queryKey,
      state: e.state as QueryEntryState<unknown, unknown>,
      promise: e.promise,
      meta: e.options.meta,
    })),
    mutationCache.getAll().map((m) => ({
      mutationKey: m.options.mutationKey,
      state: m.state,
      meta: m.options.meta,
      scope: m.options.scope,
    })),
    options,
  );
}

/** Populates `client` cache entries from a previously dehydrated state snapshot. */
export function hydrate(client: QueryClient, state: DehydratedCache, options?: HydrateOptions): void {
  const queryCache = client.getQueryCache();
  const mutationCache = client.getMutationCache();
  const env = client.getRuntimeEnv();
  const selected = selectHydrateQueries(state, (hash) => queryCache.get(hash)?.state.dataUpdatedAt, options);
  env.scheduler.batch(() => {
    for (const q of selected) {
      const existing = queryCache.get(q.queryHash);
      if (existing) {
        if (q.state.data !== undefined) existing.setData(q.state.data, q.state.dataUpdatedAt);
      } else {
        const entry = queryCache.build(
          client.defaultQueryOptions({ queryKey: q.queryKey, meta: q.meta }),
          q.state as QueryEntryState<unknown, Error>,
        );
        if (q.promise !== undefined && q.state.status === "pending") {
          void q.promise.then((resolved) => entry.setData(resolved, env.clock.now()), () => undefined);
        }
      }
    }
    for (const m of state.mutations) {
      mutationCache.build(
        client.defaultMutationOptions({ mutationKey: m.mutationKey, meta: m.meta, scope: m.scope }),
        m.state as MutationEntryState<unknown, Error, void, unknown>,
      );
    }
  });
}
