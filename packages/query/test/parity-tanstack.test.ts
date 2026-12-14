// Public API parity with the installed @tanstack/query-core release.
import { describe, expect, it } from "vite-plus/test";
import * as bevelo from "../src/live/index";
import * as beveloCore from "../src/pure/index";

// The query package does not include Node typings, so load the builtin through a
// computed specifier: createRequire still resolves @tanstack/query-core from the
// bench workspace that declares it.
const nodeModule = (await import("node" + ":module")) as {
  createRequire(filename: string | URL): (id: string) => unknown;
};
const requireFromBench = nodeModule.createRequire(new URL("../../../bench/size/package.json", import.meta.url));
const tanstack = requireFromBench("@tanstack/query-core") as Record<string, unknown>;

const RUNTIME_EXPORTS = [
  "Query",
  "Mutation",
  "isServer",
  "dataTagSymbol",
  "dataTagErrorSymbol",
  "unsetMarker",
] as const;

// Query, Mutation, and the server flag live in the live layer; the markers are pure.
const LIVE_ONLY_EXPORTS: ReadonlySet<string> = new Set(["Query", "Mutation", "isServer"]);

const QUERY_METHODS = [
  "setOptions",
  "setData",
  "setState",
  "cancel",
  "destroy",
  "reset",
  "isActive",
  "isDisabled",
  "isStale",
  "isStaleByTime",
  "onFocus",
  "onOnline",
  "addObserver",
  "removeObserver",
  "getObserversCount",
  "invalidate",
  "fetch",
] as const;

const MUTATION_METHODS = ["setOptions", "addObserver", "removeObserver", "continue", "execute", "destroy"] as const;

const QUERY_CACHE_METHODS = ["notify", "hasListeners", "onSubscribe", "onUnsubscribe"] as const;

const MUTATION_CACHE_METHODS = [
  ...QUERY_CACHE_METHODS,
  "add",
  "canRun",
  "runNext",
] as const;

function expectMethods(target: object, names: readonly string[], label: string): void {
  for (const name of names) {
    expect(typeof (target as Record<string, unknown>)[name], `${label} is missing ${name}()`).toBe("function");
  }
}

describe("TanStack query-core public API parity", () => {
  it("exports the missing Query, Mutation, and marker names", () => {
    for (const name of RUNTIME_EXPORTS) {
      expect(tanstack[name], `@tanstack/query-core does not export ${name}`).toBeDefined();
      expect(bevelo[name as keyof typeof bevelo], `@bevelo/query does not export ${name}`).toBeDefined();
      if (!LIVE_ONLY_EXPORTS.has(name)) {
        expect(beveloCore[name as keyof typeof beveloCore], `@bevelo/query/core does not export ${name}`).toBeDefined();
      }
    }
  });

  it("uses TanStack-compatible marker symbols and server flag", () => {
    expect(typeof bevelo.dataTagSymbol).toBe("symbol");
    expect(typeof bevelo.dataTagErrorSymbol).toBe("symbol");
    expect(typeof bevelo.unsetMarker).toBe("symbol");
    expect(String(bevelo.dataTagSymbol)).toBe(String(tanstack.dataTagSymbol));
    expect(String(bevelo.dataTagErrorSymbol)).toBe(String(tanstack.dataTagErrorSymbol));
    expect(String(bevelo.unsetMarker)).toBe(String(tanstack.unsetMarker));
    expect(typeof bevelo.isServer).toBe(typeof tanstack.isServer);
    expect(bevelo.isServer).toBe(tanstack.isServer);
  });

  it("exposes TanStack Query public methods on the Query class", () => {
    expect(bevelo.Query, "@bevelo/query Query is not a constructor").toBeTypeOf("function");
    expect(bevelo.Query).toBe(bevelo.QueryEntry);
    const tanstackQuery = (tanstack.Query as { readonly prototype: object }).prototype;
    expectMethods(tanstackQuery, QUERY_METHODS, "@tanstack/query-core Query");
    expectMethods(bevelo.Query.prototype, QUERY_METHODS, "@bevelo/query Query");
  });

  it("exposes TanStack Mutation public methods on the Mutation class", () => {
    expect(bevelo.Mutation, "@bevelo/query Mutation is not a constructor").toBeTypeOf("function");
    expect(bevelo.Mutation).toBe(bevelo.MutationEntry);
    const tanstackMutation = (tanstack.Mutation as { readonly prototype: object }).prototype;
    expectMethods(tanstackMutation, MUTATION_METHODS, "@tanstack/query-core Mutation");
    expectMethods(bevelo.Mutation.prototype, MUTATION_METHODS, "@bevelo/query Mutation");
  });

  it("exposes TanStack QueryCache methods and listener state", () => {
    const cache = new bevelo.QueryCache();
    expectMethods(cache, QUERY_CACHE_METHODS, "@bevelo/query QueryCache");
    expect(cache.hasListeners()).toBe(false);
    const unsubscribe = cache.subscribe(() => undefined);
    expect(cache.hasListeners()).toBe(true);
    unsubscribe();
    expect(cache.hasListeners()).toBe(false);
  });

  it("exposes TanStack MutationCache methods and scope gates", async () => {
    const cache = new bevelo.MutationCache();
    expectMethods(cache, MUTATION_CACHE_METHODS, "@bevelo/query MutationCache");
    expect(cache.hasListeners()).toBe(false);
    const unsubscribe = cache.subscribe(() => undefined);
    expect(cache.hasListeners()).toBe(true);
    unsubscribe();
    expect(cache.hasListeners()).toBe(false);

    const mutation = cache.build({ mutationFn: async () => 1 });
    expect(cache.canRun(mutation)).toBe(true);
    await expect(cache.runNext(mutation)).resolves.toBeUndefined();
  });

  it("constructs Query entries directly with the TanStack config shape", () => {
    const client = new bevelo.QueryClient();
    const query = new bevelo.Query({
      client,
      queryKey: ["direct", { nested: true }],
      queryHash: "custom-direct-hash",
      options: { queryKey: ["direct", { nested: true }], queryFn: async () => "value", staleTime: 50 },
    });
    expect(query.queryKey).toEqual(["direct", { nested: true }]);
    expect(query.queryHash).toBe("custom-direct-hash");
    expect(query.options.staleTime).toBe(50);
    expect(query.state.status).toBe("pending");
  });

  it("honors an explicit queryHash across client fetch and defaulted getters", async () => {
    const client = new bevelo.QueryClient({
      defaultOptions: {
        queries: { queryHash: "stable-explicit-hash" },
      },
    });
    const key = ["explicit-hash", { order: 1 }];
    const data = await client.fetchQuery({
      queryKey: key,
      queryFn: async () => 123,
    });
    expect(data).toBe(123);
    expect(client.getQueryCache().get("stable-explicit-hash")).toBeDefined();
    expect(client.getQueryData(key)).toBe(123);
    expect(client.getQueryState(key)?.data).toBe(123);
    expect(client.getQueryCache().find({ queryKey: key, exact: true })?.queryHash).toBe("stable-explicit-hash");
  });

  it("matches exact keys through a defaulted queryKeyHashFn", async () => {
    const queryKeyHashFn = (key: readonly unknown[]) => `custom:${String(key[0])}`;
    const client = new bevelo.QueryClient({
      defaultOptions: {
        queries: { queryKeyHashFn: queryKeyHashFn as never },
      },
    });
    const data = await client.fetchQuery({
      queryKey: ["custom-fn", 1],
      queryFn: async () => "hashed",
    });
    expect(data).toBe("hashed");
    expect(client.getQueryData(["custom-fn", 1])).toBe("hashed");
    expect(client.getQueryCache().find({ queryKey: ["custom-fn", 1], exact: true })?.state.data).toBe("hashed");

    await client.fetchQuery({
      queryKey: ["custom-fn", 2],
      queryFn: async () => "hashed-2",
    });
    const exactOne = client.getQueryCache().findAll({ queryKey: ["custom-fn", 1], exact: true });
    expect(exactOne).toHaveLength(1);
    expect(exactOne[0]?.queryKey).toEqual(["custom-fn", 1]);
  });

  it("emits TanStack observerAdded and observerRemoved cache events", async () => {
    const client = new bevelo.QueryClient();
    const seen: string[] = [];
    const unsubscribeCache = client.getQueryCache().subscribe((event) => {
      seen.push(event.type);
    });
    const observer = new bevelo.QueryObserver(client, {
      queryKey: ["events"],
      queryFn: async () => "ready",
    });
    const unsubscribe = observer.subscribe(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));
    unsubscribe();
    unsubscribeCache();
    expect(seen).toContain("observerAdded");
    expect(seen).toContain("observerRemoved");
    expect(seen).not.toContain("watcherAdded");
    expect(seen).not.toContain("watcherRemoved");
  });
});
