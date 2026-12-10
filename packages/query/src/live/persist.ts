// Throttled persistence of dehydrated QueryClient snapshots to sync or async storages.
// @experimental

import type { DehydratedCache, DehydrateOptions, HydrateOptions } from "../pure/types";
import type { ClockTimerHandle } from "./drivers";
import type { QueryClient } from "./client";
import { dehydrate, hydrate } from "./hydration-client";

export interface StorageLike {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
}

export interface PersistedCacheEnvelope {
  readonly timestamp: number;
  readonly buster: string;
  readonly clientState: DehydratedCache;
}

export interface Persister {
  persistClient(client: PersistedCacheEnvelope): void | Promise<void>;
  restoreClient(): PersistedCacheEnvelope | undefined | Promise<PersistedCacheEnvelope | undefined>;
  removeClient(): void | Promise<void>;
}

export interface StoragePersisterOptions {
  readonly storage: StorageLike | undefined;
  readonly key?: string | undefined;
  readonly throttleTime?: number | undefined;
  readonly serialize?: ((envelope: PersistedCacheEnvelope) => string) | undefined;
  readonly deserialize?: ((raw: string) => PersistedCacheEnvelope) | undefined;
}

/** Creates a `Persister` backed by `localStorage`, `sessionStorage`, or custom async storage. */
export function createStoragePersister(options: StoragePersisterOptions): Persister {
  const storageKey = options.key ?? "bevelo:query-cache";
  const serialize = options.serialize ?? JSON.stringify;
  const deserialize = options.deserialize ?? ((raw: string) => JSON.parse(raw) as PersistedCacheEnvelope);

  return {
    async persistClient(envelope): Promise<void> {
      if (!options.storage) return;
      await options.storage.setItem(storageKey, serialize(envelope));
    },
    async restoreClient(): Promise<PersistedCacheEnvelope | undefined> {
      if (!options.storage) return undefined;
      const raw = await options.storage.getItem(storageKey);
      if (raw === null || raw === "") return undefined;
      try {
        return deserialize(raw);
      } catch {
        await options.storage.removeItem(storageKey);
        return undefined;
      }
    },
    async removeClient(): Promise<void> {
      if (!options.storage) return;
      await options.storage.removeItem(storageKey);
    },
  };
}

export interface PersistClientOptions {
  readonly queryClient: QueryClient;
  readonly persister: Persister;
  readonly maxAge?: number | undefined;
  readonly buster?: string | undefined;
  readonly throttleMs?: number | undefined;
  readonly dehydrateOptions?: DehydrateOptions | undefined;
  readonly hydrateOptions?: HydrateOptions | undefined;
}

export interface PersistClientHandle {
  readonly restorePromise: Promise<void>;
  unsubscribe(): void;
}

/** Restores cached queries from `persister` and subscribes to persist future updates. */
export function persistQueryClient(options: PersistClientOptions): PersistClientHandle {
  const {
    queryClient,
    persister,
    maxAge = 24 * 60 * 60_000,
    buster = "",
    throttleMs = 1_000,
    dehydrateOptions,
    hydrateOptions,
  } = options;

  const env = queryClient.getRuntimeEnv();
  let disposed = false;
  let pendingTimer: ClockTimerHandle | undefined;
  let unsubQuery: (() => void) | undefined;
  let unsubMutation: (() => void) | undefined;

  const saveNow = (): void => {
    if (disposed) return;
    const envelope: PersistedCacheEnvelope = {
      timestamp: env.clock.now(),
      buster,
      clientState: dehydrate(queryClient, dehydrateOptions),
    };
    void Promise.resolve(persister.persistClient(envelope)).catch(() => undefined);
  };

  const scheduleSave = (): void => {
    if (disposed) return;
    if (throttleMs <= 0) {
      saveNow();
      return;
    }
    if (pendingTimer !== undefined) return;
    pendingTimer = env.clock.setTimeout(() => {
      pendingTimer = undefined;
      saveNow();
    }, throttleMs);
  };

  const subscribe = (): void => {
    if (disposed) return;
    unsubQuery = queryClient.getQueryCache().subscribe(scheduleSave);
    unsubMutation = queryClient.getMutationCache().subscribe(scheduleSave);
  };

  const restorePromise = Promise.resolve(persister.restoreClient())
    .then(async (envelope) => {
      if (disposed || envelope === undefined) return;
      const expired =
        Number.isFinite(maxAge) && env.clock.now() - envelope.timestamp > maxAge;
      const busted = envelope.buster !== buster;
      if (expired || busted) {
        await persister.removeClient();
        return;
      }
      hydrate(queryClient, envelope.clientState, hydrateOptions);
    })
    .finally(() => {
      subscribe();
    });

  return {
    restorePromise,
    unsubscribe(): void {
      disposed = true;
      if (pendingTimer !== undefined) {
        pendingTimer.cancel();
        pendingTimer = undefined;
      }
      unsubQuery?.();
      unsubMutation?.();
      unsubQuery = undefined;
      unsubMutation = undefined;
    },
  };
}
