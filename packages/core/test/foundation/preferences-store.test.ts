import { describe, expect, it, vi } from "vite-plus/test";
import { memoryBackend, type StorageBackend } from "../../src/foundation/storage/backend";
import { definePreference, enumCodec } from "../../src/foundation/preferences/definition";
import { preferencePolicy } from "../../src/foundation/preferences/policy";
import { createPreferenceStore } from "../../src/foundation/preferences/store";

const rawScheme = definePreference<"system" | "light" | "dark">({
  key: "color-scheme",
  defaultValue: "system",
  codec: enumCodec(["system", "light", "dark"] as const),
});

const jsonScheme = definePreference({ key: "color-scheme", defaultValue: "system" });

const sessionScheme = definePreference<"system" | "light" | "dark">({
  key: "color-scheme",
  defaultValue: "system",
  codec: enumCodec(["system", "light", "dark"] as const),
  persist: "session",
});

/** A backend that counts what the store did to it. */
function counting(inner: StorageBackend): {
  backend: StorageBackend;
  reads: () => number;
  writes: () => number;
} {
  let reads = 0;
  let writes = 0;
  return {
    reads: () => reads,
    writes: () => writes,
    backend: {
      read: (key) => {
        reads += 1;
        return inner.read(key);
      },
      write: (key, value) => {
        writes += 1;
        return inner.write(key, value);
      },
      remove: (key) => inner.remove(key),
    },
  };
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

describe("createPreferenceStore", () => {
  it("reads its default, with one identity, until something is stored", () => {
    const store = createPreferenceStore({ definition: jsonScheme, backend: memoryBackend() });
    expect(store.get()).toBe("system");
    expect(store.get()).toBe("system");
    expect(store.key).toBe("color-scheme");
    expect(store.status()).toEqual({
      value: "system",
      source: "default",
      stored: "absent",
      persistence: "persist",
    });
  });

  it("writes the definition's text, and a second store reads it", () => {
    const backend = memoryBackend();
    const first = createPreferenceStore({ definition: rawScheme, backend });
    expect(first.set("dark")).toBe("stored");
    expect(backend.read("color-scheme")).toBe("dark");

    const second = createPreferenceStore({ definition: rawScheme, backend });
    expect(second.get()).toBe("dark");
    expect(second.status()).toMatchObject({ value: "dark", source: "stored", stored: "valid" });
  });

  it("writes JSON for a JSON definition, so the codec decides the stored text", () => {
    const backend = memoryBackend();
    createPreferenceStore({ definition: jsonScheme, backend }).set("dark");
    expect(backend.read("color-scheme")).toBe('"dark"');
  });

  it("does not write and does not notify when the value is already shown", () => {
    const backend = memoryBackend();
    const store = createPreferenceStore({ definition: rawScheme, backend });
    const listener = vi.fn();
    store.subscribe(listener);

    expect(store.set("system")).toBe("unchanged");
    expect(backend.read("color-scheme")).toBeNull();
    expect(store.set("dark")).toBe("stored");
    expect(store.set("dark")).toBe("unchanged");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("lets an equals decide that a rebuilt object is the same value", () => {
    interface Size {
      width: number;
      height: number;
    }
    const pane = definePreference<Size>({
      key: "pane",
      defaultValue: { width: 1, height: 1 },
      equals: (a, b) => a.width === b.width && a.height === b.height,
    });
    const store = createPreferenceStore({ definition: pane, backend: memoryBackend() });
    const listener = vi.fn();
    store.subscribe(listener);

    expect(store.set({ width: 1, height: 1 })).toBe("unchanged");
    expect(store.set({ width: 2, height: 1 })).toBe("stored");
    expect(store.set({ width: 2, height: 1 })).toBe("unchanged");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("repairs a stored value that no longer validates, by default", () => {
    const backend = memoryBackend();
    backend.write("color-scheme", "sepia");
    const store = createPreferenceStore({ definition: rawScheme, backend });

    // The first read is the one that sees the payload, so it is the one that can
    // report it.
    expect(store.status()).toMatchObject({ source: "default", stored: "invalid" });
    expect(store.get()).toBe("system");
    expect(backend.read("color-scheme")).toBeNull();
    // The repair is a one-off: the next read finds nothing rather than the payload
    // it already rejected.
    expect(store.status()).toMatchObject({ stored: "absent" });
  });

  it("keeps an invalid value when the policy says keep", () => {
    const backend = memoryBackend();
    backend.write("color-scheme", "sepia");
    const store = createPreferenceStore({
      definition: rawScheme,
      backend,
      policy: preferencePolicy(rawScheme, { invalidStored: "keep" }),
    });
    expect(store.get()).toBe("system");
    expect(backend.read("color-scheme")).toBe("sepia");
    expect(store.status().stored).toBe("invalid");
  });

  it("never reads or writes the area for a session-only preference", () => {
    const inner = memoryBackend();
    inner.write("color-scheme", "dark");
    const counted = counting(inner);
    const store = createPreferenceStore({ definition: sessionScheme, backend: counted.backend });

    // The value an earlier build persisted is not read: "this session only" would
    // be false if it were.
    expect(store.get()).toBe("system");
    expect(counted.reads()).toBe(0);

    expect(store.set("light")).toBe("session");
    expect(counted.writes()).toBe(0);
    expect(inner.read("color-scheme")).toBe("dark");
    expect(store.get()).toBe("light");
    expect(store.status()).toEqual({
      value: "light",
      source: "memory",
      stored: "absent",
      persistence: "session",
    });

    const listener = vi.fn();
    store.subscribe(listener);
    store.reset();
    expect(store.get()).toBe("system");
    expect(listener).toHaveBeenLastCalledWith("system");
    expect(inner.read("color-scheme")).toBe("dark");
  });

  it("takes a store's persistence override over the definition's", () => {
    const sessionOnly = counting(memoryBackend());
    const persisted = createPreferenceStore({
      definition: rawScheme,
      backend: sessionOnly.backend,
      policy: preferencePolicy(rawScheme, { persistence: "session" }),
    });
    expect(persisted.set("dark")).toBe("session");
    expect(sessionOnly.writes()).toBe(0);

    const written = memoryBackend();
    const remembered = createPreferenceStore({
      definition: sessionScheme,
      backend: written,
      policy: preferencePolicy(sessionScheme, { persistence: "persist" }),
    });
    expect(remembered.set("dark")).toBe("stored");
    expect(written.read("color-scheme")).toBe("dark");
  });

  it("keeps a value whose write was refused, and retries it when asked again", () => {
    const backend = flaky(memoryBackend(), 1);
    const store = createPreferenceStore({ definition: rawScheme, backend });
    expect(store.set("dark")).toBe("unavailable");
    expect(store.get()).toBe("dark");
    expect(store.status()).toMatchObject({ value: "dark", source: "memory" });

    expect(store.set("dark")).toBe("stored");
    expect(store.status()).toMatchObject({ source: "stored", stored: "valid" });
  });

  it("refuses a value the codec cannot write, and changes nothing", () => {
    const throwing = definePreference<string>({
      key: "boom",
      defaultValue: "safe",
      codec: {
        encode: () => {
          throw new Error("no text for you");
        },
        decode: (stored) => stored,
      },
    });
    const backend = memoryBackend();
    const store = createPreferenceStore({ definition: throwing, backend });
    const listener = vi.fn();
    store.subscribe(listener);

    expect(store.set("next")).toBe("unserializable");
    expect(store.get()).toBe("safe");
    expect(backend.read("boom")).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });

  it("refuses a value the codec cannot read back", () => {
    const lossy = definePreference<string>({
      key: "lossy",
      defaultValue: "safe",
      codec: { encode: (value) => value, decode: () => undefined },
    });
    expect(createPreferenceStore({ definition: lossy, backend: memoryBackend() }).set("next")).toBe(
      "unserializable",
    );

    const brokenReader = definePreference<string>({
      key: "broken",
      defaultValue: "safe",
      codec: {
        encode: (value) => value,
        decode: () => {
          throw new Error("decode");
        },
      },
    });
    const store = createPreferenceStore({ definition: brokenReader, backend: memoryBackend() });
    expect(store.set("next")).toBe("unserializable");
    expect(store.get()).toBe("safe");
  });

  it("takes the value it stores, so a caller cannot mutate it afterwards", () => {
    interface Size {
      width: number;
      height: number;
    }
    const pane = definePreference<Size>({ key: "pane", defaultValue: { width: 1, height: 1 } });
    const store = createPreferenceStore({ definition: pane, backend: memoryBackend() });
    const size = { width: 3, height: 4 };
    store.set(size);
    size.width = 99;
    expect(store.get()).toEqual({ width: 3, height: 4 });
    expect(store.get()).toBe(store.get());
  });

  it("owns its default, so the definition cannot change it later", () => {
    const shared = { width: 1, height: 1 };
    const pane = definePreference<{ width: number; height: number }>({
      key: "pane",
      defaultValue: shared,
    });
    const store = createPreferenceStore({ definition: pane, backend: memoryBackend() });
    shared.width = 99;
    expect(store.get()).toEqual({ width: 1, height: 1 });
  });

  it("resets to the default, removes the text, and notifies once", () => {
    const backend = memoryBackend();
    const store = createPreferenceStore({ definition: rawScheme, backend });
    const listener = vi.fn();
    store.subscribe(listener);
    store.set("dark");

    store.reset();
    expect(backend.read("color-scheme")).toBeNull();
    expect(store.get()).toBe("system");
    expect(listener).toHaveBeenLastCalledWith("system");
    expect(listener).toHaveBeenCalledTimes(2);

    store.reset();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("removes a stored default without notifying: nothing changed", () => {
    const backend = memoryBackend();
    // A stored value that happens to be the default: the text is there, so a reset
    // removes it, but the value never changes, so nothing is announced.
    backend.write("color-scheme", "system");
    const store = createPreferenceStore({ definition: rawScheme, backend });
    const listener = vi.fn();
    store.subscribe(listener);
    store.reset();
    expect(backend.read("color-scheme")).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });

  it("resets a value whose write was refused, notifying the default", () => {
    const store = createPreferenceStore({
      definition: rawScheme,
      backend: flaky(memoryBackend(), 1),
    });
    const listener = vi.fn();
    store.subscribe(listener);
    store.set("dark");
    store.reset();
    expect(listener).toHaveBeenLastCalledWith("system");
    expect(store.status()).toMatchObject({ source: "default", stored: "absent" });
  });

  it("notifies each subscription separately, and survives a listener that throws", () => {
    const store = createPreferenceStore({ definition: rawScheme, backend: memoryBackend() });
    const broken = vi.fn(() => {
      throw new Error("listener bug");
    });
    const healthy = vi.fn();
    const twice = vi.fn();
    store.subscribe(broken);
    store.subscribe(healthy);
    const stop = store.subscribe(twice);
    const stopAgain = store.subscribe(twice);

    expect(() => store.set("dark")).not.toThrow();
    expect(healthy).toHaveBeenCalledTimes(1);
    expect(twice).toHaveBeenCalledTimes(2);

    stop();
    stopAgain();
    store.set("light");
    expect(twice).toHaveBeenCalledTimes(2);
  });

  it("reads a backend that throws as nothing stored", () => {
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
    const store = createPreferenceStore({ definition: rawScheme, backend: hostile });
    expect(store.get()).toBe("system");
    expect(store.set("dark")).toBe("unavailable");
    expect(store.get()).toBe("dark");
    expect(() => store.reset()).not.toThrow();
    expect(store.get()).toBe("system");
  });

  it("sees a write another store made, and keeps the new value", () => {
    const backend = memoryBackend();
    const reader = createPreferenceStore({ definition: rawScheme, backend });
    expect(reader.get()).toBe("system");

    const writer = createPreferenceStore({ definition: rawScheme, backend });
    writer.set("dark");
    expect(reader.get()).toBe("dark");
    expect(reader.status()).toMatchObject({ source: "stored", stored: "valid" });
  });

  it("keeps two namespaces apart, under escaped keys", () => {
    const backend = memoryBackend();
    const one = createPreferenceStore({ definition: rawScheme, backend, namespace: "table:a" });
    const two = createPreferenceStore({ definition: rawScheme, backend, namespace: "table" });
    one.set("dark");
    expect(two.get()).toBe("system");
    expect(one.key).toBe("table%3Aa:color-scheme");
    expect(two.key).toBe("table:color-scheme");
    expect(backend.read("table%3Aa:color-scheme")).toBe("dark");
  });
});
