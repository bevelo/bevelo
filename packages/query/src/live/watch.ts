// Standalone watcher factories taking a QueryClient explicitly.
export {
  createInfiniteWatcher as watchInfiniteQuery,
  createMutationWatcher as watchMutation,
  createQueriesWatcher as watchQueries,
  createQueryWatcher as watchQuery,
} from "./observers";
