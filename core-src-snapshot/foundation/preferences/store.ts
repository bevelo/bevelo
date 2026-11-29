// The store: a preference definition attached to a host's storage. It is the only
// stateful module in the domain, and it exists to make three things true.
//
// 1. A read is cheap and stable. The resolved value is cached by the exact stored
//    text, so get() twice in a row answers the same object and a framework's
//    snapshot comparison is a reference check; the cache is invalidated by bytes,
//    not by time, so a second tab's write is picked up on the next read.
// 2. A write happens only when the value changes. A control bound to the store is
//    set many times to the value it already shows — a render loop does it every
//    frame — and a store that wrote and notified each time is a render loop.
// 3. A failed write is still a value. The store keeps it in memory, because a
//    control that jumps back after a quota refusal reads as a broken app, and
//    reports the failure so the host can say "not saved".
//
// The backend and the policy are arguments. There is no default storage: a store
// that found localStorage by itself would be untestable, and the stable
// createPreferences already covers the "I just want localStorage" case.

import type { BackendWrite, StorageBackend } from "../storage/backend";
import { namespacedKey } from "../storage/key";
import {
  resolvePreference,
  type PreferenceDefinition,
  type PreferencePersistence,
  type PreferenceResolution,
  type StoredState,
} from "./definition";
import { persists, preferencePolicy, removesInvalid, type PreferencePolicy } from "./policy";

/**
 * What a set did.
 *
 * "session" and "unavailable" both mean the value is in effect but not stored; the
 * difference is that a session-only preference meant it. "unserializable" means the
 * codec refused the value and nothing changed, which is why it is the one answer a
 * caller must not ignore.
 * @experimental
 */
export type PreferenceWrite = "stored" | "session" | "unavailable" | "unserializable" | "unchanged";

/**
 * What the store currently holds and where it came from. "memory" is a value that
 * is in effect but not in storage: the preference is session-only, or its write
 * was refused.
 * @experimental
 */
export interface PreferenceStatus<T> {
  readonly value: T;
  readonly source: "stored" | "default" | "memory";
  readonly stored: StoredState;
  readonly persistence: PreferencePersistence;
}

/**
 * What a preference store is configured with.
 * @experimental
 */
export interface PreferenceStoreOptions<T> {
  /** The value model: key, default, codec, equality and intended lifetime. */
  readonly definition: PreferenceDefinition<T>;
  /** Where the text lives. No default, for the reason in the module comment. */
  readonly backend: StorageBackend;
  /** The namespace the key is joined to; omitted means the key as it was defined. */
  readonly namespace?: string;
  /** This store's persistence policy; defaults to the definition's own. */
  readonly policy?: PreferencePolicy;
}

/**
 * One preference attached to one key.
 * @experimental
 */
export interface PreferenceStore<T> {
  /** The key this store reads and writes, namespace included. */
  readonly key: string;
  /** The current value: the same object until the stored text changes. */
  get(): T;
  /** Writes the value, unless a read already shows it. */
  set(value: T): PreferenceWrite;
  /** Removes the stored value and notifies with the default, if that changes it. */
  reset(): void;
  /** Hears every change. Returns the function that stops it. */
  subscribe(listener: (value: T) => void): () => void;
  /** The value, where it came from, what storage holds and how long it lives. */
  status(): PreferenceStatus<T>;
}

/** The last resolved text, kept so the same bytes keep one identity. */
interface Resolved<T> {
  readonly text: string | null;
  readonly resolution: PreferenceResolution<T>;
}

/**
 * The definition's default as a value the store owns.
 *
 * The codec is asked to round-trip it, which is exactly what a reload does: a
 * default the codec cannot carry is handed back unchanged rather than dropped,
 * because a preference without a default is a bug the store should not invent a
 * second default for.
 */
function ownedValue<T>(definition: PreferenceDefinition<T>): T {
  try {
    const text = definition.codec.encode(definition.defaultValue);
    const value = definition.codec.decode(text);
    return value === undefined ? definition.defaultValue : value;
  } catch {
    return definition.defaultValue;
  }
}

/**
 * A preference over a backend, with the domain's policies applied.
 * @experimental
 */
export function createPreferenceStore<T>(options: PreferenceStoreOptions<T>): PreferenceStore<T> {
  const definition = options.definition;
  const policy = options.policy ?? preferencePolicy(definition);
  const key = options.namespace === undefined ? definition.key : namespacedKey(options.namespace, definition.key);
  const persist = persists(policy);
  const backend = options.backend;
  const fallback = ownedValue(definition);
  const listeners = new Set<(value: T) => void>();
  /** The last resolution, keyed by the text it came from. */
  let cached: Resolved<T> | undefined;
  /** The value a failed or session-only write is holding; it wins over storage. */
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
      // A backend that throws on read is a backend that holds nothing.
      return null;
    }
  };

  const resolution = (): PreferenceResolution<T> => {
    if (!persist) {
      // A session-only preference does not read the area at all: a value kept by
      // an earlier build would make "this session only" false, and the read is
      // the only place that promise can be kept.
      return { value: fallback, stored: "absent", source: "default", repair: false };
    }
    const text = readText();
    if (cached !== undefined && cached.text === text) {
      return cached.resolution;
    }
    const resolved = resolvePreference(definition, text);
    const next: PreferenceResolution<T> =
      resolved.source === "default" ? { ...resolved, value: fallback } : resolved;
    if (removesInvalid(policy, next)) {
      try {
        backend.remove(key);
      } catch {
        // The default is the value either way; the removal is housekeeping.
      }
    }
    cached = { text, resolution: next };
    return next;
  };

  const get = (): T => (unsaved !== undefined ? unsaved.value : resolution().value);

  const set = (value: T): PreferenceWrite => {
    if (definition.equals(get(), value)) {
      // An equal value is no change, except when the equal value is the one whose
      // write failed: that is a retry, and the freed quota should get it.
      if (unsaved === undefined || !persist) {
        return "unchanged";
      }
    }
    let text: string;
    try {
      text = definition.codec.encode(value);
    } catch {
      return "unserializable";
    }
    let canonical: T | undefined;
    try {
      canonical = definition.codec.decode(text);
    } catch {
      canonical = undefined;
    }
    if (canonical === undefined) {
      // A codec that cannot read back what it wrote would change the value on the
      // next load. Refusing is the only answer that does not lie, and the round
      // trip is also how the store takes ownership of the value it holds.
      return "unserializable";
    }
    const next = canonical;
    if (!persist) {
      unsaved = { value: next };
      cached = undefined;
      notify(next);
      return "session";
    }
    let outcome: BackendWrite;
    try {
      outcome = backend.write(key, text);
    } catch {
      outcome = { kind: "refused", reason: "unavailable" };
    }
    if (outcome.kind === "refused") {
      unsaved = { value: next };
      cached = undefined;
      notify(next);
      return "unavailable";
    }
    unsaved = undefined;
    cached = { text, resolution: { value: next, stored: "valid", source: "stored", repair: false } };
    notify(next);
    return "stored";
  };

  const reset = (): void => {
    const previous = get();
    const hadUnsaved = unsaved !== undefined;
    unsaved = undefined;
    cached = undefined;
    if (persist) {
      try {
        backend.remove(key);
      } catch {
        // Nothing to restore: the default is the answer whether the bytes went or not.
      }
    }
    if (hadUnsaved || !definition.equals(previous, fallback)) {
      notify(fallback);
    }
  };

  const subscribe = (listener: (value: T) => void): (() => void) => {
    // A wrapper per subscription, so the same listener subscribed twice stops once
    // per call, the way addEventListener works.
    const entry = (value: T): void => {
      listener(value);
    };
    listeners.add(entry);
    return () => {
      listeners.delete(entry);
    };
  };

  const status = (): PreferenceStatus<T> => {
    const resolved = resolution();
    const current = unsaved;
    if (current !== undefined) {
      return { value: current.value, source: "memory", stored: resolved.stored, persistence: policy.persistence };
    }
    return { value: resolved.value, source: resolved.source, stored: resolved.stored, persistence: policy.persistence };
  };

  return { key, get, set, reset, subscribe, status };
}
