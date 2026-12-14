// Single-query entry: client, watcher, observer, entry, and cache.
export { QueryCoreClient, createQueryCoreClient } from "./client-core";
export type { QueryActivity, QueryCoreClientConfig, QueryDefaultOptions } from "./client-core";
export type { QueryClientCore, QueryClientMutations } from "./client-types";
export { createQueryStore, createQueryWatcher, QueryObserver } from "./observers/query";
export type { QueryStoreHandle, QueryWatcherHandle } from "./observers/query";
export { QueryCache, QueryEntry } from "./cache/query";
export type { FetchStrategy, FetchCallOptions, QueryCacheEvent, QueryWatcherRef } from "./cache/query";
