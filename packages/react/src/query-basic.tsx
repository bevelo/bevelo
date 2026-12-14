// Lean query-only React entry: core client, provider, and the single-query hooks.
// @experimental
import { useContext } from "react";
import type { QueryCoreClient } from "@bevelo/query/query";
import { QueryClientContext } from "./query-core";

export {
  QueryClientContext,
  QueryClientProvider,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "./query-core";
export type { QueryClientProviderProps } from "./query-core";
export { QueryCoreClient, createQueryCoreClient } from "@bevelo/query/query";
export type { QueryCoreClientConfig } from "@bevelo/query/query";
export { queryOptions } from "@bevelo/query/core";

/** Returns the nearest core client, for calls that take an explicit client. */
export function useCoreQueryClient(explicitClient?: QueryCoreClient): QueryCoreClient {
  const client = explicitClient ?? useContext(QueryClientContext);
  if (!client) {
    throw new Error("No QueryClient set; wrap the tree in <QueryClientProvider client={...}>");
  }
  return client;
}
