import { describe, expect, it } from "vite-plus/test";
import * as queryEntry from "../src/live/query";
import * as infiniteEntry from "../src/live/infinite";
import * as mutationsEntry from "../src/live/mutations";
import * as queriesEntry from "../src/live/queries";
import * as streamEntry from "../src/live/stream";
import * as cacheEntry from "../src/live/cache";

describe("feature entries", () => {
  it("exposes the single-query surface", () => {
    expect(typeof queryEntry.createQueryWatcher).toBe("function");
    expect(queryEntry.QueryObserver).toBeTypeOf("function");
    expect(queryEntry.QueryCache).toBeTypeOf("function");
    expect(queryEntry.QueryEntry).toBeTypeOf("function");
    expect(queryEntry.QueryCoreClient).toBeTypeOf("function");
  });

  it("creates a query-only client without mutation state", () => {
    const client = queryEntry.createQueryCoreClient();
    expect(client.getQueryCache()).toBeDefined();
    expect(client.isMutating()).toBe(0);
  });

  it("exposes the infinite surface", () => {
    expect(typeof infiniteEntry.createInfiniteBehavior).toBe("function");
    expect(typeof infiniteEntry.createInfiniteWatcher).toBe("function");
    expect(infiniteEntry.InfiniteQueryObserver).toBeTypeOf("function");
  });

  it("exposes the mutation surface", () => {
    expect(typeof mutationsEntry.createMutationWatcher).toBe("function");
    expect(mutationsEntry.MutationObserver).toBeTypeOf("function");
    expect(mutationsEntry.MutationCache).toBeTypeOf("function");
    expect(mutationsEntry.MutationEntry).toBeTypeOf("function");
  });

  it("exposes the multi-query surface", () => {
    expect(typeof queriesEntry.createQueriesWatcher).toBe("function");
    expect(queriesEntry.QueriesObserver).toBeTypeOf("function");
  });

  it("exposes the stream helper", () => {
    expect(typeof streamEntry.streamedQuery).toBe("function");
  });

  it("exposes both caches with the compatibility aliases", () => {
    expect(cacheEntry.QueryCache).toBeTypeOf("function");
    expect(cacheEntry.MutationCache).toBeTypeOf("function");
    expect(cacheEntry.Query).toBe(cacheEntry.QueryEntry);
    expect(cacheEntry.Mutation).toBe(cacheEntry.MutationEntry);
  });
});
