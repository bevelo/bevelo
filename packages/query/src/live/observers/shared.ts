// Shared helpers for the query watchers and observers.
import { hashQueryKeyByOptions, samePrimitiveKey } from "../../pure/key";
import { keepEqual } from "../../pure/structural";
import type { InfiniteSnapshot, QueryKey, QuerySnapshot, QuerySpec } from "../../pure/types";
import { notifyManager } from "../manager/notify";
import { notifyEach } from "@bevelo/runtime/store";

export { samePrimitiveKey };

export const PENDING_PROMISE: Promise<never> = /* @__PURE__ */ new Promise(() => undefined);

export function notifyListeners(listeners: Set<() => void>) {
  notifyEach(listeners, (l) => notifyManager.wrapNotify(l));
}

export function hashOfSpec<TQueryFnData, TError, TData, TQueryKey extends QueryKey>(
  spec: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
): string {
  return spec.queryHash ?? hashQueryKeyByOptions(spec.queryKey, spec);
}

export function shareValue<T>(
  sharing: QuerySpec<unknown, unknown, T, QueryKey>["structuralSharing"],
  prev: T | undefined,
  next: T,
): T {
  if (typeof sharing === "function") return sharing(prev, next) as T;
  return sharing !== false ? keepEqual(prev, next) : next;
}

export function shallowSnapshotEqual<TData, TError>(a: QuerySnapshot<TData, TError>, b: QuerySnapshot<TData, TError>): boolean {
  return (
    a.status === b.status &&
    a.fetchPhase === b.fetchPhase &&
    a.isEnabled === b.isEnabled &&
    Object.is(a.data, b.data) &&
    Object.is(a.error, b.error) &&
    a.isPlaceholderData === b.isPlaceholderData &&
    a.isStale === b.isStale &&
    a.isFetchedAfterMount === b.isFetchedAfterMount &&
    a.dataUpdatedAt === b.dataUpdatedAt &&
    a.errorUpdatedAt === b.errorUpdatedAt &&
    a.failureCount === b.failureCount
  );
}

export function shallowInfiniteEqual<TPage, TParam, TError, TData>(
  a: InfiniteSnapshot<TPage, TParam, TError, TData>,
  b: InfiniteSnapshot<TPage, TParam, TError, TData>,
): boolean {
  return (
    shallowSnapshotEqual(a, b) &&
    a.hasNextPage === b.hasNextPage &&
    a.hasPreviousPage === b.hasPreviousPage &&
    a.isFetchingNextPage === b.isFetchingNextPage &&
    a.isFetchingPreviousPage === b.isFetchingPreviousPage &&
    a.isFetchNextPageError === b.isFetchNextPageError &&
    a.isFetchPreviousPageError === b.isFetchPreviousPageError
  );
}
