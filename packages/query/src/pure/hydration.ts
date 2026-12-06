// Pure cache dehydration and hydration selection helpers.
import type {
  DehydratedCache,
  DehydratedMutation,
  DehydratedQuery,
  DehydrateOptions,
  HydrateOptions,
  MutationEntryState,
  MutationMeta,
  QueryEntryState,
  QueryKey,
  QueryMeta,
} from "./types";

export function defaultShouldDehydrateQuery(record: {
  readonly queryKey: QueryKey;
  readonly queryHash: string;
  readonly state: QueryEntryState<unknown, unknown>;
}): boolean {
  return record.state.status === "success";
}

export function defaultShouldDehydrateMutation(record: {
  readonly mutationKey: QueryKey | undefined;
  readonly state: MutationEntryState<unknown, unknown, unknown, unknown>;
}): boolean {
  return record.state.isPaused;
}

export interface RawDehydratableQuery {
  readonly queryHash: string;
  readonly queryKey: QueryKey;
  readonly state: QueryEntryState<unknown, unknown>;
  readonly promise?: Promise<unknown> | undefined;
  readonly meta?: QueryMeta | undefined;
}

export interface RawDehydratableMutation {
  readonly mutationKey?: QueryKey | undefined;
  readonly state: MutationEntryState<unknown, unknown, unknown, unknown>;
  readonly meta?: MutationMeta | undefined;
  readonly scope?: { readonly id: string } | undefined;
}

/** Converts live cache records into a serializable `DehydratedCache` snapshot. */
export function packCache(
  queries: readonly RawDehydratableQuery[],
  mutations: readonly RawDehydratableMutation[],
  options: DehydrateOptions = {},
): DehydratedCache {
  const shouldQuery = options.shouldDehydrateQuery ?? defaultShouldDehydrateQuery;
  const shouldMutation = options.shouldDehydrateMutation ?? defaultShouldDehydrateMutation;
  const serializeData = options.serializeData;

  const outQueries: DehydratedQuery[] = [];
  for (const q of queries) {
    if (!shouldQuery(q)) continue;
    const rawData = q.state.data;
    const data = serializeData && rawData !== undefined ? serializeData(rawData) : rawData;
    const isPendingWithPromise = q.state.status === "pending" && q.promise !== undefined;
    outQueries.push({
      queryHash: q.queryHash,
      queryKey: q.queryKey,
      state: {
        ...q.state,
        data,
        // Pending promises reset fetchPhase to idle on hydration unless settled.
        fetchPhase: isPendingWithPromise ? "fetching" : "idle",
      },
      ...(q.meta !== undefined ? { meta: q.meta } : {}),
      ...(isPendingWithPromise ? { promise: q.promise } : {}),
    });
  }

  const outMutations: DehydratedMutation[] = [];
  for (const m of mutations) {
    if (!shouldMutation({ mutationKey: m.mutationKey, state: m.state })) continue;
    outMutations.push({
      state: m.state,
      ...(m.mutationKey !== undefined ? { mutationKey: m.mutationKey } : {}),
      ...(m.meta !== undefined ? { meta: m.meta } : {}),
      ...(m.scope !== undefined ? { scope: m.scope } : {}),
    });
  }

  return {
    queries: outQueries,
    mutations: outMutations,
  };
}

/** Filters dehydrated queries to those fresher than existing cache entries and deserializes data. */
export function selectHydrateQueries(
  cache: DehydratedCache,
  existingUpdatedAt: (queryHash: string) => number | undefined,
  options: HydrateOptions = {},
): readonly DehydratedQuery[] {
  const deserialize = options.deserializeData;
  const accepted: DehydratedQuery[] = [];

  for (const entry of cache.queries) {
    const existingTs = existingUpdatedAt(entry.queryHash);
    if (existingTs !== undefined && existingTs >= entry.state.dataUpdatedAt) {
      continue;
    }
    const rawData = entry.state.data;
    const data = deserialize && rawData !== undefined ? deserialize(rawData) : rawData;
    accepted.push({
      ...entry,
      state: {
        ...entry.state,
        data,
      },
    });
  }

  return accepted;
}
