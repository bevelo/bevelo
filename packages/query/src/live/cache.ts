// QueryCache, QueryEntry, MutationCache, and MutationEntry with deduplication, GC, and serial scopes.
export * from "./cache/shared";
export * from "./cache/query";
export * from "./cache/mutation";

/** TanStack Query-compatible public name for `QueryEntry`. */
export { QueryEntry as Query } from "./cache/query";

/** TanStack Query-compatible public name for `MutationEntry`. */
export { MutationEntry as Mutation } from "./cache/mutation";
