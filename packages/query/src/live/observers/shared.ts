// Shared helpers for the query watchers and observers.
import { hashQueryKeyByOptions } from "../../pure/key";
import { keepEqual } from "../../pure/structural";
import type {
  InfiniteSnapshot,
  QueryKey,
  QuerySnapshot,
  QuerySpec,
  RefetchIntervalValue,
  RefetchTrigger,
} from "../../pure/types";
import { notifyManager } from "../manager/notify";

import type { QueryEntry } from "../cache";

export const PENDING_PROMISE: Promise<never> = /* @__PURE__ */ new Promise(() => undefined);

export function notifyListeners(listeners: Set<() => void>): void {
  if (listeners.size === 0) return;
  if (listeners.size === 1) {
    const first = listeners.values().next().value;
    if (first !== undefined) notifyManager.wrapNotify(first);
    return;
  }
  for (const listener of Array.from(listeners)) {
    if (listeners.has(listener)) notifyManager.wrapNotify(listener);
  }
}

export function samePrimitiveKey(a: QueryKey, b: QueryKey): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const item = a[i];
    if (item !== null && typeof item === "object") return false;
    if (!Object.is(item, b[i])) return false;
  }
  return true;
}

export function hashOfSpec<TQueryFnData, TError, TData, TQueryKey extends QueryKey>(
  spec: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
): string {
  return spec.queryHash ?? hashQueryKeyByOptions(spec.queryKey, spec);
}

/**
 * Applies TanStack-compatible options that are cheap to normalize once per
 * watcher creation/update instead of per result computation: `suspense` implies
 * `throwOnError` unless the caller set it explicitly. Returns the original
 * object unchanged for the common case.
 */
export function normalizeSpec<TQueryFnData, TError, TData, TQueryKey extends QueryKey>(
  spec: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
): QuerySpec<TQueryFnData, TError, TData, TQueryKey> {
  if (spec.suspense !== true || spec.throwOnError !== undefined) return spec;
  return { ...spec, throwOnError: true };
}

export function evalEnabled<TData, TError, TQueryKey extends QueryKey>(
  enabled: QuerySpec<TData, TError, unknown, TQueryKey>["enabled"],
  entry: QueryEntry<TData, TError, TQueryKey>,
  isSkipped: boolean,
): boolean {
  if (isSkipped) return false;
  return typeof enabled === "function"
    ? enabled(entry)
    : enabled !== false;
}

export function evalTrigger<TData, TError, TQueryKey extends QueryKey>(
  trigger: RefetchTrigger<TData, TError, TQueryKey> | undefined,
  entry: QueryEntry<TData, TError, TQueryKey>,
): boolean | "always" {
  return typeof trigger === "function"
    ? trigger(entry)
    : (trigger ?? true);
}

export function evalInterval<TData, TError, TQueryKey extends QueryKey>(
  interval: RefetchIntervalValue<TData, TError, TQueryKey> | undefined,
  entry: QueryEntry<TData, TError, TQueryKey>,
): number | false {
  return typeof interval === "function"
    ? (interval(entry) ?? false)
    : (interval ?? false);
}

export function resolveChangeProps<TData, TError>(
  propSpec: QuerySpec<unknown, TError, TData, QueryKey>["notifyOnChangeProps"] | QuerySpec<unknown, TError, TData, QueryKey>["trackedProps"],
): readonly string[] | "all" | undefined {
  return (typeof propSpec === "function" ? propSpec() : propSpec) as readonly string[] | "all" | undefined;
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
