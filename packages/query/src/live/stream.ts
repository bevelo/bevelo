// Helper for turning an AsyncIterable stream into a progressive QueryFn.
// @experimental
import type { QueryFn, QueryFnContext, QueryKey } from "../pure/types";

export interface SimpleStreamConfig<TChunk, TQueryKey extends QueryKey> {
  readonly streamFn: (
    context: QueryFnContext<TQueryKey>,
  ) => AsyncIterable<TChunk> | Promise<AsyncIterable<TChunk>>;
  readonly refetchMode?: "reset" | "append" | "replace";
  readonly reducer?: never;
  readonly initialValue?: never;
}

export interface ReducibleStreamConfig<TChunk, TData, TQueryKey extends QueryKey> {
  readonly streamFn: (
    context: QueryFnContext<TQueryKey>,
  ) => AsyncIterable<TChunk> | Promise<AsyncIterable<TChunk>>;
  readonly refetchMode?: "reset" | "append" | "replace";
  readonly reducer: (acc: TData, chunk: TChunk) => TData;
  readonly initialValue: TData;
}

export type StreamedQueryConfig<
  TChunk = unknown,
  TData = readonly TChunk[],
  TQueryKey extends QueryKey = QueryKey,
> =
  | SimpleStreamConfig<TChunk, TQueryKey>
  | ReducibleStreamConfig<TChunk, TData, TQueryKey>;

/**
 * Wraps an `AsyncIterable` source into a `QueryFn` that progressively publishes chunks
 * through `context.commitChunk` while keeping `fetchPhase: "fetching"` until completion.
 */
export function streamedQuery<
  TChunk = unknown,
  TData = readonly TChunk[],
  TQueryKey extends QueryKey = QueryKey,
>(
  config: StreamedQueryConfig<TChunk, TData, TQueryKey>,
): QueryFn<TData, TQueryKey> {
  const mode = config.refetchMode ?? "reset";
  const reduceChunk =
    config.reducer ??
    ((acc: unknown, chunk: TChunk) => [...(acc as readonly TChunk[]), chunk]);

  return async (context: QueryFnContext<TQueryKey>): Promise<TData> => {
    let acc: TData = (
      config.reducer !== undefined ? config.initialValue : []
    ) as TData;

    if (mode === "reset" && context.commitChunk) {
      context.commitChunk(acc);
    }

    const iterable = await config.streamFn(context);
    for await (const chunk of iterable) {
      if (context.signal.aborted) break;
      acc = reduceChunk(acc, chunk) as TData;
      if (mode !== "replace" && context.commitChunk) {
        context.commitChunk(acc);
      }
    }

    return acc;
  };
}
