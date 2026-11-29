// A store over one key: the envelope, the migration chain and the schema, wired
// to a backend. It is the only module in the domain that keeps state, and the
// state it keeps is deliberately small — the last decoded payload, and the value a
// failed write could not persist.
//
// Three decisions shape it.
//
// 1. The backend and the clock are arguments, never globals. A store that reached
//    for localStorage could not be tested, and a store that read Date.now() would
//    make an expiry test wait. The host passes both once; nothing above this file
//    has to know either exists.
// 2. Reading can fail in eight named ways and every one is a value. An app that
//    silently shows the default for a payload written by a newer version has no
//    way to warn the user, and the warning is the whole point of versioning.
// 3. A value is only "unchanged" when the read agrees, so no write and no
//    listener call happens for a control that was set to what it already shows.
//    That matters for a store attached to a framework, where every notification
//    is a render.
//
// Reading is cached by stored text, not by time: the same bytes decode to the same
// object until something writes, which is the identity a snapshot comparison
// needs. The expiry is re-checked against the clock on every read, because a cache
// hit must not keep serving a value past its instant.

import type { BackendWrite, StorageBackend } from "./backend";
import { encodeEnvelope, readEnvelope, type EnvelopeRefusal } from "./envelope";
import { namespacedKey } from "./key";
import { migrate, type Migration } from "./migrations";

/**
 * Why a stored payload was not used. The envelope's reasons, plus the two the
 * store adds: the chain could not cross a version boundary, and the schema refused
 * what the chain produced.
 * @experimental
 */
export type StoreReadReason = EnvelopeRefusal | "migration-failed" | "invalid";

/**
 * What a read found. The source says where the value came from; the reason says
 * why the stored payload was not it, when it was not.
 * @experimental
 */
export interface VersionedRead<T> {
  readonly value: T;
  /**
   * "stored" is the payload; "default" is the fallback because storage held
   * nothing usable; "memory" is a value whose write failed or has not been
   * written yet, which is still what the reader should see.
   */
  readonly source: "stored" | "default" | "memory";
  /** Omitted when source is "stored": there was nothing to explain. */
  readonly reason?: StoreReadReason;
}

/**
 * What a write did. "unserializable" is this domain's own refusal: the value is
 * outside JSON (a cycle, a BigInt), so there is no payload to keep.
 * @experimental
 */
export type StoreWrite =
  | { readonly kind: "written" }
  | { readonly kind: "unchanged" }
  | { readonly kind: "refused"; readonly reason: "quota" | "unavailable" | "unserializable" };

/**
 * What a versioned store is configured with.
 * @experimental
 */
export interface VersionedStoreOptions<T> {
  /** The key inside the namespace, or the whole key when there is no namespace. */
  readonly key: string;
  /** The namespace this store owns, joined with the key by namespacedKey. */
  readonly namespace?: string;
  /** The schema version this build writes; whole numbers from 1. */
  readonly version: number;
  /** The steps from every older version to this one, migrations[0] being v1 to v2. */
  readonly migrations?: readonly Migration[];
  /** Validates what the chain produced; omitted means the payload is trusted. */
  readonly schema?: (value: unknown) => T | undefined;
  /** The value before anything was stored, and after reset(). */
  readonly default: T;
  /** Where the bytes live. No default: a store that found storage by itself could
   * not be tested, and would reach for a global. */
  readonly backend: StorageBackend;
  /** The clock an expiry is judged by. No default, for the same reason. */
  readonly now: () => number;
  /** How long a written value lasts, in milliseconds; omitted means it does not
   * expire. */
  readonly ttl?: number;
  /** What "the same value" means; omitted means identity, which is what a
   * primitive or a frozen object wants. */
  readonly equals?: (a: T, b: T) => boolean;
}

/**
 * What one write may override.
 * @experimental
 */
export interface VersionedSetOptions {
  /** This write's lifetime, in milliseconds, over the store's own ttl. */
  readonly ttl?: number;
}

/**
 * A value kept under a namespaced key, with a version, a migration chain and an
 * expiry.
 * @experimental
 */
export interface VersionedStore<T> {
  /** The key the store reads and writes, namespace included. */
  readonly key: string;
  /** The current value, which is the same object until the stored bytes change. */
  get(): T;
  /** What a read found, with the reason the default was used when it was. */
  read(): VersionedRead<T>;
  /** Writes the value, unless it is already what a read shows. */
  set(value: T, options?: VersionedSetOptions): StoreWrite;
  /** Removes the stored payload and notifies with the default, if that changes
   * anything. */
  reset(): void;
  /** Hears every write and reset. Returns the function that stops it. */
  subscribe(listener: (value: T) => void): () => void;
}

/** One decoded payload, kept so the same bytes keep one identity. */
interface Snapshot<T> {
  readonly text: string;
  readonly value: T;
  readonly expiresAt: number | undefined;
  readonly reason: StoreReadReason | undefined;
}

/** A JSON copy of a value, for a store that must own what it returns. */
function copyOf<T>(value: T): T {
  if (value === null || typeof value !== "object") {
    return value;
  }
  try {
    const text = JSON.stringify(value);
    return text === undefined ? value : (JSON.parse(text) as T);
  } catch {
    return value;
  }
}

/**
 * Refuses a lifetime that cannot be stored.
 *
 * NaN is the one that matters: it serialises to null, which reads back as an
 * unreadable payload, so a store given a NaN ttl would write something nothing can
 * ever read again. Refusing it at the call that supplied it is the only place the
 * mistake is still visible.
 */
function assertTtl(ttl: number | undefined): void {
  if (ttl === undefined) {
    return;
  }
  if (!Number.isFinite(ttl) || ttl < 0) {
    throw new Error("A ttl is a non-negative, finite number of milliseconds, not " + String(ttl) + ".");
  }
}

/**
 * A store over one backend key.
 *
 * The default is copied once, at construction, so a caller holding the options
 * object cannot mutate what every fallback read returns; the copy is the object
 * the store hands out, which is why reads of the default have one identity too.
 * @experimental
 */
export function createVersionedStore<T>(options: VersionedStoreOptions<T>): VersionedStore<T> {
  if (!Number.isInteger(options.version) || options.version < 1) {
    throw new Error("A versioned store writes whole versions from 1, not " + String(options.version) + ".");
  }
  assertTtl(options.ttl);
  const version = options.version;
  const key = options.namespace === undefined ? options.key : namespacedKey(options.namespace, options.key);
  const backend = options.backend;
  const migrations = options.migrations ?? [];
  const schema = options.schema;
  const equals = options.equals ?? Object.is;
  const fallback = copyOf(options.default);
  const listeners = new Set<(value: T) => void>();
  /** The last decoded payload, keyed by the exact bytes it came from. */
  let cache: Snapshot<T> | undefined;
  /** The value a failed write could not keep; it wins over storage until a write
   * succeeds, so a control does not jump back after a quota refusal. */
  let unsaved: { readonly value: T } | undefined;

  const notify = (value: T): void => {
    for (const listener of [...listeners]) {
      try {
        listener(value);
      } catch {
        // One broken listener must not stop the others or the write.
      }
    }
  };

  const readText = (): string | null => {
    try {
      return backend.read(key);
    } catch {
      // A backend that throws on read is a backend that holds nothing: the
      // alternative is an exception in a render.
      return null;
    }
  };

  const decode = (text: string): Snapshot<T> => {
    const envelope = readEnvelope(text, { version, now: options.now() });
    if (envelope.kind === "refused") {
      return { text, value: fallback, expiresAt: undefined, reason: envelope.reason };
    }
    const migrated = migrate(envelope.value, envelope.version, version, migrations);
    if (migrated.kind !== "migrated") {
      return { text, value: fallback, expiresAt: undefined, reason: "migration-failed" };
    }
    const value = schema === undefined ? (migrated.value as T) : schema(migrated.value);
    if (value === undefined) {
      return { text, value: fallback, expiresAt: undefined, reason: "invalid" };
    }
    return { text, value, expiresAt: envelope.expiresAt, reason: undefined };
  };

  const read = (): VersionedRead<T> => {
    if (unsaved !== undefined) {
      return { value: unsaved.value, source: "memory" };
    }
    const text = readText();
    if (text === null) {
      cache = undefined;
      return { value: fallback, source: "default", reason: "absent" };
    }
    const snapshot = cache !== undefined && cache.text === text ? cache : (cache = decode(text));
    const reason = snapshot.reason;
    if (reason !== undefined) {
      return { value: snapshot.value, source: "default", reason };
    }
    if (snapshot.expiresAt !== undefined && snapshot.expiresAt <= options.now()) {
      // The clock, not the bytes, decided: the cached payload stays cached, but
      // this read cannot serve it past its instant.
      return { value: fallback, source: "default", reason: "expired" };
    }
    return { value: snapshot.value, source: "stored" };
  };

  const get = (): T => read().value;

  const set = (value: T, setOptions: VersionedSetOptions = {}): StoreWrite => {
    const ttl = setOptions.ttl === undefined ? options.ttl : setOptions.ttl;
    assertTtl(ttl);
    if (unsaved === undefined && equals(get(), value)) {
      return { kind: "unchanged" };
    }
    const expiresAt = ttl === undefined ? undefined : options.now() + ttl;
    const text = encodeEnvelope(value, expiresAt === undefined ? { version } : { version, expiresAt });
    if (text === undefined) {
      return { kind: "refused", reason: "unserializable" };
    }
    let outcome: BackendWrite;
    try {
      outcome = backend.write(key, text);
    } catch {
      outcome = { kind: "refused", reason: "unavailable" };
    }
    const kept = copyOf(value);
    if (outcome.kind === "refused") {
      unsaved = { value: kept };
      cache = undefined;
      notify(kept);
      return { kind: "refused", reason: outcome.reason };
    }
    unsaved = undefined;
    cache = { text, value: kept, expiresAt, reason: undefined };
    notify(kept);
    return { kind: "written" };
  };

  const reset = (): void => {
    const previous = get();
    const hadUnsaved = unsaved !== undefined;
    unsaved = undefined;
    cache = undefined;
    try {
      backend.remove(key);
    } catch {
      // Nothing to restore: the default is the answer whether the bytes went or not.
    }
    if (hadUnsaved || !equals(previous, fallback)) {
      notify(fallback);
    }
  };

  const subscribe = (listener: (value: T) => void): (() => void) => {
    // A wrapper per subscription, so the same listener subscribed twice stops
    // once per call, the way addEventListener works.
    const entry = (value: T): void => {
      listener(value);
    };
    listeners.add(entry);
    return () => {
      listeners.delete(entry);
    };
  };

  return { key, get, read, set, reset, subscribe };
}
