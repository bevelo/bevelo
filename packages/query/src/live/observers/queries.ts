// Multi-query watcher and observer.
import type { QueryKey, QueryLike, QuerySnapshot, QuerySpec } from "../../pure/types";
import type { ReadableStore } from "@bevelo/runtime/store";
import type { QueryClientCore } from "../client-types";
import { QueryObserver } from "./query";
import { hashOfSpec, notifyListeners, samePrimitiveKey } from "./shared";

export interface QueriesWatcherHandle<TCombined = readonly QuerySnapshot<unknown, unknown>[]>
  extends ReadableStore<TCombined> {
  update(
    queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
    combine?: (results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined,
  ): void;
  getOptimistic(
    queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
    combine?: (results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined,
  ): TCombined;
  getObservers(): readonly QueryObserver<unknown, unknown, unknown, QueryKey>[];
  getQueries(): readonly QueryLike<unknown, unknown, QueryKey>[];
  hasListeners(): boolean;
  dispose(): void;
}

/** Watches multiple queries in parallel with optional result combiner. */
export function createQueriesWatcher<TCombined = readonly QuerySnapshot<unknown, unknown>[]>(
  client: QueryClientCore,
  initialQueries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
  initialCombine?: (results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined,
): QueriesWatcherHandle<TCombined> {
  let observers: QueryObserver<unknown, unknown, unknown, QueryKey>[] = [];
  let unsubs: (() => void)[] = [];
  let combineFn = initialCombine;
  let currentValue!: TCombined;
  let lastRaw: readonly QuerySnapshot<unknown, unknown>[] = [];
  let hasComputed = false;
  const listeners = new Set<() => void>();
  let mounted = false;

  const rebuild = (specs: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[]) => {
    const prev = observers;
    let positionalStable = prev.length === specs.length;
    if (positionalStable) {
      for (let i = 0; i < specs.length; i += 1) {
        if (!samePrimitiveKey(specs[i]!.queryKey, prev[i]!.getCurrentQuery().queryKey)) {
          positionalStable = false;
          break;
        }
      }
    }
    if (positionalStable) {
      for (let i = 0; i < specs.length; i += 1) prev[i]!.setOptions(specs[i]!);
      return;
    }

    const prevUnsubs = unsubs;
    const prevByHash = new Map<string, QueryObserver<unknown, unknown, unknown, QueryKey>[]>();
    const unsubByObserver = new Map<QueryObserver<unknown, unknown, unknown, QueryKey>, () => void>();
    const prevIndexByObserver = new Map<QueryObserver<unknown, unknown, unknown, QueryKey>, number>();
    for (let i = 0; i < prev.length; i += 1) {
      const observer = prev[i]!;
      prevIndexByObserver.set(observer, i);
      if (mounted) unsubByObserver.set(observer, prevUnsubs[i]!);
      const hash = observer.getCurrentQuery().queryHash;
      const bucket = prevByHash.get(hash);
      if (bucket) bucket.push(observer);
      else prevByHash.set(hash, [observer]);
    }
    const reused = new Set<QueryObserver<unknown, unknown, unknown, QueryKey>>();
    const nextObservers: QueryObserver<unknown, unknown, unknown, QueryKey>[] = [];
    const nextUnsubs: (() => void)[] = [];

    for (let index = 0; index < specs.length; index += 1) {
      const input = specs[index]!;
      const defaulted = client.defaultQueryOptions(input);
      const hash = defaulted.queryHash ?? hashOfSpec(defaulted);
      const observer = prevByHash.get(hash)?.shift() ?? new QueryObserver(client, defaulted);
      reused.add(observer);
      observer.setOptions(defaulted);
      nextObservers.push(observer);
      if (mounted) {
        const existingUnsub = unsubByObserver.get(observer);
        if (existingUnsub !== undefined && prevIndexByObserver.get(observer) === index) {
          unsubByObserver.delete(observer);
          nextUnsubs.push(existingUnsub);
        } else {
          if (existingUnsub !== undefined) {
            existingUnsub();
            unsubByObserver.delete(observer);
          }
          nextUnsubs.push(observer.subscribe(recomputeAndNotify));
        }
      }
    }

    for (const observer of prev) {
      if (!reused.has(observer)) observer.destroy();
    }
    if (mounted) {
      for (const unsub of unsubByObserver.values()) unsub();
    }
    observers = nextObservers;
    unsubs = nextUnsubs;
  };

  const recompute = (): TCombined => {
    const len = observers.length;
    if (hasComputed && len === lastRaw.length && lastRaw.every((prev, i) => Object.is(observers[i]!.getCurrentResult(), prev))) {
      return currentValue;
    }
    const raw = observers.map((o) => o.getCurrentResult());
    lastRaw = raw;
    hasComputed = true;
    return combineFn ? combineFn(raw) : (raw as unknown as TCombined);
  };

  const recomputeAndNotify = () => {
    const prev = currentValue;
    const next = recompute();
    if (!Object.is(prev, next)) {
      currentValue = next;
      notifyListeners(listeners);
    }
  };

  rebuild(initialQueries);
  currentValue = recompute();

  return {
    get: () => currentValue,
    subscribe(listener): () => void {
      const first = listeners.size === 0;
      listeners.add(listener);
      if (first) {
        mounted = true;
        unsubs = observers.map((o) => o.subscribe(recomputeAndNotify));
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          mounted = false;
          for (const u of unsubs) u();
          unsubs = [];
        }
      };
    },
    update(queries, combine) {
      if (combine !== combineFn) hasComputed = false;
      combineFn = combine;
      rebuild(queries);
      currentValue = recompute();
    },
    getOptimistic(queries, combine): TCombined {
      const results = queries.map(
        (spec, idx) => observers[idx]?.getOptimisticResult(spec) ?? new QueryObserver(client, spec).getOptimisticResult(spec),
      );
      return combine ? combine(results) : (results as unknown as TCombined);
    },
    getObservers: () => observers,
    getQueries: () => observers.map((o) => o.getCurrentQuery()),
    hasListeners: (): boolean => listeners.size > 0,
    dispose() {
      listeners.clear();
      mounted = false;
      for (const u of unsubs) u();
      unsubs = [];
      for (const o of observers) o.destroy();
      observers = [];
    },
  };
}

/** Class observer watching multiple parallel queries with optional combiner. */
export class QueriesObserver<TCombined = readonly QuerySnapshot<unknown, unknown>[]> {
  readonly #watcher: QueriesWatcherHandle<TCombined>;
  readonly #onPropTracked = (key: string) => {
    for (const target of this.#watcher.getObservers()) {
      target.trackProp(key as keyof QuerySnapshot<unknown, unknown>);
    }
  };

  constructor(
    readonly client: QueryClientCore,
    queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
    options?: { readonly combine?: ((results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined) | undefined },
  ) {
    this.#watcher = createQueriesWatcher(client, queries, options?.combine);
  }

  subscribe = (listener: (result: TCombined) => void): (() => void) => this.#watcher.subscribe(() => listener(this.#watcher.get()));
  setQueries = (
    queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
    options?: { readonly combine?: ((results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined) | undefined },
  ) => this.#watcher.update(queries, options?.combine);
  getCurrentResult = () => this.#watcher.get();
  getObservers = () => this.#watcher.getObservers();
  getQueries = () => this.#watcher.getQueries();
  hasListeners = () => this.#watcher.hasListeners();
  onSubscribe = () => undefined;
  onUnsubscribe = () => undefined;
  destroy = () => this.#watcher.dispose();
  dispose = () => this.destroy();

  getOptimisticResult(
    queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
    combine?: (results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined,
  ): readonly [
    raw: readonly QuerySnapshot<unknown, unknown>[],
    combine: (input?: readonly QuerySnapshot<unknown, unknown>[]) => TCombined,
    track: () => readonly QuerySnapshot<unknown, unknown>[],
  ] {
    const defaultedQueries = queries.map((input) => this.client.defaultQueryOptions(input));
    const currentObservers = this.#watcher.getObservers();
    let steadyState = currentObservers.length === defaultedQueries.length;
    if (steadyState) {
      for (let i = 0; i < defaultedQueries.length; i += 1) {
        const defaulted = defaultedQueries[i]!;
        const hash = defaulted.queryHash ?? hashOfSpec(defaulted);
        if (currentObservers[i]!.getCurrentQuery().queryHash !== hash) {
          steadyState = false;
          break;
        }
      }
    }

    const matches = steadyState
      ? defaultedQueries.map((defaulted, index) => ({
          defaulted,
          observer: currentObservers[index]!,
        }))
      : (() => {
          const previousByHash = new Map<string, QueryObserver<unknown, unknown, unknown, QueryKey>[]>();
          for (const observer of currentObservers) {
            const hash = observer.getCurrentQuery().queryHash;
            const bucket = previousByHash.get(hash);
            if (bucket) bucket.push(observer);
            else previousByHash.set(hash, [observer]);
          }
          return defaultedQueries.map((defaulted) => {
            const hash = defaulted.queryHash ?? hashOfSpec(defaulted);
            return {
              defaulted,
              observer: previousByHash.get(hash)?.shift() ?? new QueryObserver(this.client, defaulted),
            };
          });
        })();

    const raw = matches.map((match) => match.observer.getOptimisticResult(match.defaulted));
    const asCombined = (input: readonly QuerySnapshot<unknown, unknown>[]): TCombined =>
      combine !== undefined ? combine(input) : (input as unknown as TCombined);
    const trackFn = steadyState
      ? this.#onPropTracked
      : (key: string) => {
          for (const target of matches) target.observer.trackProp(key as keyof QuerySnapshot<unknown, unknown>);
        };
    return [
      raw,
      (input) => asCombined(input ?? raw),
      () =>
        matches.map((match, index) => {
          const result = raw[index]!;
          return match.defaulted.notifyOnChangeProps !== undefined
            ? result
            : match.observer.trackResult(result, trackFn);
        }),
    ];
  }
}
