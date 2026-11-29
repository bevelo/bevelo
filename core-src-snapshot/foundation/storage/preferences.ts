// Preferences are a foundation module: one value, remembered across reloads,
// tolerant of whatever is in storage, is the same need in every settings panel,
// theme switch and table view. It is one of the modules here that touches a
// host environment (a Storage), so the policy is written down rather than
// scattered:
//
//   - the value is JSON, so a preference can only be data;
//   - a schema turns unknown storage into T or rejects it, and anything corrupt
//     reads as the default instead of throwing during a render;
//   - a failed write (quota, read-only storage, a private-mode frame) still
//     works for the rest of the session, in memory, so the control the user just
//     moved does not jump back;
//   - absent storage is not an error: the default still reads and writes still
//     notify.
//
// This file is the stable half of the storage domain and is kept as it shipped.
// The versioned store, the migration chain and the namespacing rule live in the
// sibling modules; every one of those is experimental, and this pair is not.
//
// @stable - shipped: a component relies on this module, so its names follow semver.

/** What a preferences store is configured with. */
export interface PreferencesOptions<T> {
  /** The storage key. Namespaced by the host; this module adds no prefix. */
  readonly key: string;
  /** The storage to use. Defaults to localStorage, then to memory. */
  readonly area?: Storage;
  /** Validates what was stored; undefined means "not a value of this shape". */
  readonly schema?: (value: unknown) => T | undefined;
  /** The value before anything was stored, and after clear(). */
  readonly default: T;
}

/** A preference value that survives a reload. */
export interface Preferences<T> {
  /** The current value: storage if it holds one, otherwise the default. */
  get(): T;
  /** Writes the value and notifies subscribers. */
  set(value: T): void;
  /** Calls the listener with the new value on every set or clear; returns an
   * unsubscribe. */
  subscribe(listener: (value: T) => void): () => void;
  /** Removes the stored value and restores the default. */
  clear(): void;
}

/** A Storage that lives for the session; the seam a test or a host with no
 * storage at all can pass to createPreferences. */
export function memoryStorage(): Storage {
  const data = new Map<string, string>();
  const storage = {
    get length(): number {
      return data.size;
    },
    clear(): void {
      data.clear();
    },
    getItem(key: string): string | null {
      return data.get(String(key)) ?? null;
    },
    key(index: number): string | null {
      return [...data.keys()][index] ?? null;
    },
    removeItem(key: string): void {
      data.delete(String(key));
    },
    setItem(key: string, value: string): void {
      data.set(String(key), String(value));
    },
  };
  return storage as unknown as Storage;
}

/**
 * localStorage when the environment has a usable one, otherwise undefined.
 *
 * The probe is deliberate: a sandboxed frame and some privacy modes expose the
 * property but throw on the first read, and a component must not crash because
 * the host's storage policy says no.
 */
function browserStorage(): Storage | undefined {
  try {
    const candidate = (globalThis as { localStorage?: Storage }).localStorage;
    if (candidate !== undefined) {
      candidate.getItem("__ui_kit_storage_probe__");
    }
    return candidate;
  } catch {
    return undefined;
  }
}

/** A JSON copy, so a caller mutating what get() returns cannot mutate the store
 * or the shared default object. */
function copy<T>(value: T): T {
  if (value === null || typeof value !== "object") {
    return value;
  }
  try {
    const text = JSON.stringify(value);
    return text === undefined ? value : (JSON.parse(text) as T);
  } catch {
    // A value outside the JSON contract: hand it back rather than throw.
    return value;
  }
}

/**
 * A remembered value over a Storage.
 *
 * The getter reads storage every time rather than caching, because a second tab
 * or another store can write the same key; the only in-memory copy is the value
 * a failed write could not persist, which is what keeps a control responsive on
 * a full disk.
 */
export function createPreferences<T>(options: PreferencesOptions<T>): Preferences<T> {
  const area = options.area ?? browserStorage() ?? memoryStorage();
  const listeners = new Set<(value: T) => void>();
  /** The value whose write failed; it wins over storage until a write succeeds. */
  let unsaved: { readonly value: T } | undefined;

  const fallback = (): T => copy(options.default);

  const decode = (text: string | null): T | undefined => {
    if (text === null || text === undefined) {
      return undefined;
    }
    try {
      const parsed: unknown = JSON.parse(text);
      // The schema is the only validator: without one, storage is trusted,
      // which is why the value must be JSON data and nothing else.
      return options.schema ? options.schema(parsed) : (parsed as T);
    } catch {
      return undefined;
    }
  };

  const notify = (value: T): void => {
    for (const listener of listeners) {
      try {
        listener(value);
      } catch {
        // One broken listener must not stop the others or the write.
      }
    }
  };

  return {
    get(): T {
      if (unsaved !== undefined) {
        return copy(unsaved.value);
      }
      let text: string | null = null;
      try {
        text = area.getItem(options.key);
      } catch {
        text = null;
      }
      const decoded = decode(text);
      return decoded === undefined ? fallback() : decoded;
    },
    set(value: T): void {
      let text: string | undefined;
      try {
        text = JSON.stringify(value);
      } catch {
        text = undefined;
      }
      unsaved = undefined;
      try {
        if (text === undefined) {
          area.removeItem(options.key);
        } else {
          area.setItem(options.key, text);
        }
      } catch {
        // Quota or a read-only area: the value is still in effect this session.
        unsaved = { value: copy(value) };
      }
      notify(copy(value));
    },
    subscribe(listener: (value: T) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear(): void {
      unsaved = undefined;
      try {
        area.removeItem(options.key);
      } catch {
        // Nothing to do: the effective value is the default either way.
      }
      notify(fallback());
    },
  };
}
