import { describe, expect, it, vi } from "vite-plus/test";
import { memoryBackend, type StorageBackend } from "../../src/foundation/storage/backend";
import { createVersionedStore, type VersionedStore } from "../../src/foundation/storage/store";
import type { Migration } from "../../src/foundation/storage/migrations";

interface Settings {
  readonly theme: string;
  readonly size: number;
}

const settings = (theme = "system", size = 2): Settings => ({ theme, size });

const schema = (value: unknown): Settings | undefined => {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const candidate = value as { theme?: unknown; size?: unknown };
  if (typeof candidate.theme !== "string" || typeof candidate.size !== "number") {
    return undefined;
  }
  return { theme: candidate.theme, size: candidate.size };
};

/** A clock the test moves by hand; nothing in the store reads a real one. */
function clockAt(start = 0): { now: () => number; set: (value: number) => void } {
  let current = start;
  return {
    now: () => current,
    set: (value) => {
      current = value;
    },
  };
}

function store(
  backend: StorageBackend = memoryBackend(),
  now: () => number = () => 0,
): VersionedStore<Settings> {
  return createVersionedStore<Settings>({
    key: "settings",
    version: 1,
    schema,
    default: settings(),
    backend,
    now,
  });
}

/** A backend that refuses the first writes, the way a full disk stops and starts. */
function flaky(inner: StorageBackend, failures: number): StorageBackend {
  let left = failures;
  return {
    read: (key) => inner.read(key),
    write: (key, value) => {
      if (left > 0) {
        left -= 1;
        return { kind: "refused", reason: "quota" };
      }
      return inner.write(key, value);
    },
    remove: (key) => inner.remove(key),
  };
}

describe("createVersionedStore", () => {
  it("reads the default when nothing is stored, with one identity", () => {
    const backend = memoryBackend();
    const versioned = store(backend);
    const first = versioned.get();
    expect(first).toEqual(settings());
    expect(versioned.get()).toBe(first);
    expect(versioned.read()).toEqual({ value: first, source: "default", reason: "absent" });
  });

  it("keeps a primitive value and a primitive default", () => {
    const backend = memoryBackend();
    const name = createVersionedStore<string>({
      key: "name",
      version: 1,
      default: "anonymous",
      backend,
      now: () => 0,
    });
    expect(name.get()).toBe("anonymous");
    expect(name.set("ada")).toEqual({ kind: "written" });
    expect(name.get()).toBe("ada");
    expect(new Map([["a", name.get()]]).get("a")).toBe("ada");
  });

  it("hands back a default whose copy has no JSON text", () => {
    const odd = { theme: "dark", toJSON: () => undefined };
    const versioned = createVersionedStore<{ theme: string; toJSON: () => undefined }>({
      key: "odd",
      version: 1,
      default: odd,
      backend: memoryBackend(),
      now: () => 0,
    });
    expect(versioned.get()).toBe(odd);
  });

  it("hands back a default it cannot copy, rather than inventing one", () => {
    const circular: { theme: string; size: number; self?: unknown } = { theme: "dark", size: 1 };
    circular.self = circular;
    const versioned = createVersionedStore<{ theme: string; size: number; self?: unknown }>({
      key: "circular",
      version: 1,
      default: circular,
      backend: memoryBackend(),
      now: () => 0,
    });
    expect(versioned.get()).toBe(circular);
  });

  it("writes an envelope a second store reads", () => {
    const backend = memoryBackend();
    const first = store(backend);
    expect(first.set(settings("dark", 3))).toEqual({ kind: "written" });

    const text = backend.read("settings");
    expect(text).not.toBeNull();
    const envelope = JSON.parse(text ?? "null") as { version: number; value: unknown };
    expect(envelope.version).toBe(1);
    expect(envelope.value).toEqual(settings("dark", 3));

    const second = store(backend);
    expect(second.get()).toEqual(settings("dark", 3));
    expect(second.read().source).toBe("stored");
    expect(second.read().reason).toBeUndefined();
  });

  it("does not write, and does not notify, when the value is already shown", () => {
    const backend = memoryBackend();
    const versioned = store(backend);

    // Identity is the default equality, so an object rebuilt from the same fields
    // is a different value; a store over an object passes an equals that says what
    // "the same preference" means.
    expect(versioned.set(settings())).toEqual({ kind: "written" });
    versioned.reset();

    const byField = createVersionedStore<Settings>({
      key: "settings",
      version: 1,
      schema,
      default: settings(),
      backend,
      now: () => 0,
      equals: (a, b) => a.theme === b.theme && a.size === b.size,
    });
    const listener = vi.fn();
    byField.subscribe(listener);
    expect(byField.set(settings())).toEqual({ kind: "unchanged" });
    expect(backend.read("settings")).toBeNull();

    expect(byField.set(settings("dark", 3))).toEqual({ kind: "written" });
    expect(byField.set(settings("dark", 3))).toEqual({ kind: "unchanged" });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("takes the value it stores, so a caller cannot mutate it afterwards", () => {
    interface Draft {
      theme: string;
      size: number;
    }
    const versioned = createVersionedStore<Draft>({
      key: "draft",
      version: 1,
      default: { theme: "system", size: 2 },
      backend: memoryBackend(),
      now: () => 0,
    });
    const value = { theme: "dark", size: 3 };
    versioned.set(value);
    value.size = 99;
    expect(versioned.get()).toEqual({ theme: "dark", size: 3 });
    expect(versioned.get()).toBe(versioned.get());
  });

  it("owns its default, so the options object cannot change it later", () => {
    const shared = { theme: "system", size: 2 };
    const versioned = createVersionedStore<{ theme: string; size: number }>({
      key: "owned",
      version: 1,
      default: shared,
      backend: memoryBackend(),
      now: () => 0,
    });
    shared.theme = "dark";
    expect(versioned.get()).toEqual({ theme: "system", size: 2 });
  });

  it("reads a corrupt payload as the default, with the reason", () => {
    const backend = memoryBackend();
    backend.write("settings", "{not json");
    expect(store(backend).read()).toMatchObject({ source: "default", reason: "unreadable" });

    const other = memoryBackend();
    other.write("settings", "42");
    expect(store(other).read()).toMatchObject({ source: "default", reason: "unreadable" });
  });

  it("names the version failure, and refuses a newer payload", () => {
    const missing = memoryBackend();
    missing.write("settings", '{"value":{"theme":"dark","size":1}}');
    expect(store(missing).read()).toMatchObject({ source: "default", reason: "version-missing" });

    const invalid = memoryBackend();
    invalid.write("settings", '{"version":"1","value":{"theme":"dark","size":1}}');
    expect(store(invalid).read()).toMatchObject({ source: "default", reason: "version-invalid" });

    const newer = memoryBackend();
    newer.write("settings", '{"version":9,"value":{"theme":"dark","size":1}}');
    expect(store(newer).read()).toMatchObject({ source: "default", reason: "newer" });

    // A newer payload is refused for reading, and a write still replaces it: the
    // payload is the only thing this build cannot understand.
    expect(store(newer).set(settings("light", 1))).toEqual({ kind: "written" });
    expect(store(newer).read()).toMatchObject({ source: "stored" });
  });

  it("reads a payload from an older version through the chain, without writing back", () => {
    const backend = memoryBackend();
    const payload = '{"version":1,"value":"dark"}';
    backend.write("settings", payload);
    const versioned = createVersionedStore<Settings>({
      key: "settings",
      version: 2,
      migrations: [(value) => ({ theme: String(value), size: 1 })],
      schema,
      default: settings(),
      backend,
      now: () => 0,
    });
    expect(versioned.get()).toEqual(settings("dark", 1));
    expect(versioned.read()).toEqual({ value: settings("dark", 1), source: "stored" });
    // Reading is not writing: the v1 payload stays, and migrating it again costs
    // one pure call.
    expect(backend.read("settings")).toBe(payload);
  });

  it("reads a chain that cannot cross a version boundary as the default", () => {
    const backend = memoryBackend();
    backend.write("settings", '{"version":1,"value":{"theme":"dark","size":1}}');
    const versioned = createVersionedStore<Settings>({
      key: "settings",
      version: 3,
      migrations: [(value) => value],
      schema,
      default: settings(),
      backend,
      now: () => 0,
    });
    expect(versioned.read()).toMatchObject({ source: "default", reason: "migration-failed" });
  });

  it("reads a step that threw as the default", () => {
    const backend = memoryBackend();
    backend.write("settings", '{"version":1,"value":{"theme":"dark","size":1}}');
    const migrations: readonly Migration[] = [
      () => {
        throw new Error("bad step");
      },
    ];
    const versioned = createVersionedStore<Settings>({
      key: "settings",
      version: 2,
      migrations,
      schema,
      default: settings(),
      backend,
      now: () => 0,
    });
    expect(versioned.read()).toMatchObject({ source: "default", reason: "migration-failed" });
  });

  it("reads a payload the schema rejects as the default", () => {
    const backend = memoryBackend();
    backend.write("settings", '{"version":1,"value":{"theme":1,"size":2}}');
    expect(store(backend).read()).toMatchObject({ source: "default", reason: "invalid" });
  });

  it("trusts the payload when no schema is given", () => {
    const backend = memoryBackend();
    backend.write("settings", '{"version":1,"value":{"anything":true}}');
    const versioned = createVersionedStore<{ anything: boolean }>({
      key: "settings",
      version: 1,
      default: { anything: false },
      backend,
      now: () => 0,
    });
    expect(versioned.get()).toEqual({ anything: true });
  });

  it("expires at the instant, re-checking the clock on an otherwise cached read", () => {
    const backend = memoryBackend();
    const clock = clockAt();
    const versioned = store(backend, clock.now);
    versioned.set(settings("dark", 3), { ttl: 100 });
    const envelope = JSON.parse(backend.read("settings") ?? "null") as { expiresAt?: number };
    expect(envelope.expiresAt).toBe(100);

    expect(versioned.read()).toMatchObject({ source: "stored" });
    const stored = versioned.get();

    clock.set(99);
    expect(versioned.get()).toEqual(settings("dark", 3));

    clock.set(100);
    expect(versioned.get()).toEqual(settings());
    expect(versioned.read()).toMatchObject({ source: "default", reason: "expired" });

    // The expiry belongs to the clock, not to the decoded payload, so going back
    // before the instant shows the value again (a test clock, not a page).
    clock.set(50);
    expect(versioned.get()).toBe(stored);
  });

  it("uses the store's ttl when a write sets none, and the write's when it does", () => {
    const backend = memoryBackend();
    const clock = clockAt(10);
    const versioned = createVersionedStore<Settings>({
      key: "settings",
      version: 1,
      schema,
      default: settings(),
      backend,
      now: clock.now,
      ttl: 1000,
    });
    versioned.set(settings("dark", 3));
    expect((JSON.parse(backend.read("settings") ?? "null") as { expiresAt: number }).expiresAt).toBe(1010);

    versioned.set(settings("light", 1), { ttl: 5 });
    expect((JSON.parse(backend.read("settings") ?? "null") as { expiresAt: number }).expiresAt).toBe(15);
  });

  it("refuses a ttl that cannot be stored, at the call that supplied it", () => {
    const backend = memoryBackend();
    expect(() =>
      createVersionedStore<Settings>({
        key: "settings",
        version: 1,
        default: settings(),
        backend,
        now: () => 0,
        ttl: -1,
      }),
    ).toThrow(/ttl/);
    expect(() =>
      createVersionedStore<Settings>({
        key: "settings",
        version: 1,
        default: settings(),
        backend,
        now: () => 0,
        ttl: Number.NaN,
      }),
    ).toThrow(/ttl/);
    const versioned = store(backend);
    expect(() => versioned.set(settings("dark", 3), { ttl: -1 })).toThrow(/ttl/);
    expect(() => versioned.set(settings("dark", 3), { ttl: Number.NaN })).toThrow(/ttl/);
  });

  it("refuses a version that is not a whole number from one", () => {
    for (const version of [0, -1, 1.5, Number.NaN]) {
      expect(() =>
        createVersionedStore<Settings>({
          key: "settings",
          version,
          default: settings(),
          backend: memoryBackend(),
          now: () => 0,
        }),
      ).toThrow(/version/);
    }
  });

  it("keeps a value whose write was refused, and retries it when asked again", () => {
    const backend = flaky(memoryBackend(), 1);
    const versioned = store(backend);
    const listener = vi.fn();
    versioned.subscribe(listener);

    expect(versioned.set(settings("dark", 3))).toEqual({ kind: "refused", reason: "quota" });
    expect(versioned.get()).toEqual(settings("dark", 3));
    expect(versioned.read()).toEqual({ value: settings("dark", 3), source: "memory" });
    expect(listener).toHaveBeenCalledTimes(1);

    // The retry: the same value is not "unchanged" while its write is unsaved.
    expect(versioned.set(settings("dark", 3))).toEqual({ kind: "written" });
    expect(versioned.read().source).toBe("stored");
  });

  it("reports a backend that throws as unavailable, keeping the value", () => {
    const backend = memoryBackend();
    const hostile: StorageBackend = {
      read: () => {
        throw new Error("read");
      },
      write: () => {
        throw new Error("write");
      },
      remove: () => {
        throw new Error("remove");
      },
    };
    const versioned = store(hostile);
    expect(versioned.read()).toMatchObject({ source: "default", reason: "absent" });
    expect(versioned.set(settings("dark", 3))).toEqual({ kind: "refused", reason: "unavailable" });
    expect(versioned.get()).toEqual(settings("dark", 3));
    expect(() => versioned.reset()).not.toThrow();
    expect(versioned.get()).toEqual(settings());
    expect(backend.read("settings")).toBeNull();
  });

  it("refuses a value JSON cannot carry, and changes nothing", () => {
    const backend = memoryBackend();
    const versioned = store(backend);
    const listener = vi.fn();
    versioned.subscribe(listener);
    const circular: { theme: string; size: number; self?: unknown } = { theme: "dark", size: 3 };
    circular.self = circular;
    expect(versioned.set(circular)).toEqual({ kind: "refused", reason: "unserializable" });
    expect(versioned.get()).toEqual(settings());
    expect(backend.read("settings")).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });

  it("resets to the default, removes the payload, and notifies once", () => {
    const backend = memoryBackend();
    const versioned = store(backend);
    const listener = vi.fn();
    versioned.subscribe(listener);
    versioned.set(settings("dark", 3));

    versioned.reset();
    expect(backend.read("settings")).toBeNull();
    expect(versioned.get()).toEqual(settings());
    expect(listener).toHaveBeenLastCalledWith(settings());
    expect(listener).toHaveBeenCalledTimes(2);

    versioned.reset();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("resets a value whose write was refused, notifying the default", () => {
    const versioned = store(flaky(memoryBackend(), 1));
    const listener = vi.fn();
    versioned.subscribe(listener);
    versioned.set(settings("dark", 3));
    versioned.reset();
    expect(listener).toHaveBeenLastCalledWith(settings());
    expect(versioned.get()).toEqual(settings());
  });

  it("notifies each subscription separately, and survives a listener that throws", () => {
    const versioned = store();
    const broken = vi.fn(() => {
      throw new Error("listener bug");
    });
    const healthy = vi.fn();
    const twice = vi.fn();
    versioned.subscribe(broken);
    versioned.subscribe(healthy);
    const unsubscribe = versioned.subscribe(twice);
    const alsoTwice = versioned.subscribe(twice);

    expect(() => versioned.set(settings("dark", 3))).not.toThrow();
    expect(healthy).toHaveBeenCalledTimes(1);
    expect(twice).toHaveBeenCalledTimes(2);

    unsubscribe();
    alsoTwice();
    versioned.set(settings("light", 1));
    expect(twice).toHaveBeenCalledTimes(2);
  });

  it("keeps two namespaces apart, under escaped keys", () => {
    const backend = memoryBackend();
    const one = createVersionedStore<Settings>({
      key: "settings",
      namespace: "table:a",
      version: 1,
      schema,
      default: settings(),
      backend,
      now: () => 0,
    });
    const two = createVersionedStore<Settings>({
      key: "settings",
      namespace: "table",
      version: 1,
      schema,
      default: settings("light", 1),
      backend,
      now: () => 0,
    });
    one.set(settings("dark", 3));
    expect(two.get()).toEqual(settings("light", 1));
    expect(one.key).toBe("table%3Aa:settings");
    expect(two.key).toBe("table:settings");
    expect(backend.read("table%3Aa:settings")).not.toBeNull();
  });
});
