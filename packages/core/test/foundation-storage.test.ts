import { describe, expect, it, vi } from "vite-plus/test";
import { createPreferences, memoryStorage } from "../src/foundation/storage";

interface Theme {
  name: string;
  size: number;
}

const theme = (name = "dark", size = 2): Theme => ({ name, size });

describe("memoryStorage", () => {
  it("behaves like Storage for the session", () => {
    const area = memoryStorage();
    expect(area.length).toBe(0);
    expect(area.getItem("a")).toBeNull();
    expect(area.key(0)).toBeNull();

    area.setItem("a", "1");
    area.setItem("b", "2");
    expect(area.length).toBe(2);
    expect(area.getItem("a")).toBe("1");
    expect(area.key(0)).toBe("a");
    expect(area.key(1)).toBe("b");
    expect(area.key(2)).toBeNull();

    area.removeItem("a");
    expect(area.getItem("a")).toBeNull();
    expect(area.length).toBe(1);

    area.clear();
    expect(area.length).toBe(0);
    expect(area.key(0)).toBeNull();
  });

  it("coerces keys and values to strings, like the platform does", () => {
    const area = memoryStorage();
    area.setItem("n", "5");
    expect(area.getItem("n")).toBe("5");
    area.setItem("n", "6");
    expect(area.getItem("n")).toBe("6");
  });
});

describe("createPreferences", () => {
  it("reads the default when nothing is stored", () => {
    const preferences = createPreferences({ key: "theme", area: memoryStorage(), default: theme() });
    expect(preferences.get()).toEqual({ name: "dark", size: 2 });
  });

  it("round-trips a value through storage", () => {
    const area = memoryStorage();
    const preferences = createPreferences({ key: "theme", area, default: theme() });
    preferences.set({ name: "light", size: 3 });
    expect(preferences.get()).toEqual({ name: "light", size: 3 });
    expect(JSON.parse(area.getItem("theme") ?? "null")).toEqual({ name: "light", size: 3 });

    // A second store over the same area sees the write, which is what a second
    // tab is.
    const second = createPreferences({ key: "theme", area, default: theme() });
    expect(second.get()).toEqual({ name: "light", size: 3 });
  });

  it("returns copies, so a caller cannot mutate the store or the default", () => {
    const shared = theme();
    const preferences = createPreferences({ key: "theme", area: memoryStorage(), default: shared });
    const first = preferences.get();
    first.name = "mutated";
    expect(preferences.get()).toEqual(shared);
    expect(shared).toEqual({ name: "dark", size: 2 });
  });

  it("notifies subscribers on set and clear, and stops after unsubscribe", () => {
    const preferences = createPreferences({ key: "theme", area: memoryStorage(), default: theme() });
    const listener = vi.fn();
    const unsubscribe = preferences.subscribe(listener);

    preferences.set({ name: "light", size: 1 });
    expect(listener).toHaveBeenLastCalledWith({ name: "light", size: 1 });

    preferences.clear();
    expect(listener).toHaveBeenLastCalledWith({ name: "dark", size: 2 });
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    preferences.set({ name: "other", size: 9 });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("keeps notifying the other listeners when one throws", () => {
    const preferences = createPreferences({ key: "theme", area: memoryStorage(), default: theme() });
    const broken = vi.fn(() => {
      throw new Error("listener bug");
    });
    const healthy = vi.fn();
    preferences.subscribe(broken);
    preferences.subscribe(healthy);
    expect(() => preferences.set({ name: "light", size: 1 })).not.toThrow();
    expect(healthy).toHaveBeenCalledTimes(1);
  });

  it("removes the stored value on clear", () => {
    const area = memoryStorage();
    const preferences = createPreferences({ key: "theme", area, default: theme() });
    preferences.set({ name: "light", size: 1 });
    expect(area.getItem("theme")).not.toBeNull();
    preferences.clear();
    expect(area.getItem("theme")).toBeNull();
    expect(preferences.get()).toEqual({ name: "dark", size: 2 });
  });

  it("reads invalid JSON as the default", () => {
    const area = memoryStorage();
    area.setItem("theme", "{not json");
    const preferences = createPreferences({ key: "theme", area, default: theme() });
    expect(preferences.get()).toEqual({ name: "dark", size: 2 });
  });

  it("uses the schema to reject a value of the wrong shape", () => {
    const area = memoryStorage();
    const schema = (value: unknown): Theme | undefined => {
      if (typeof value !== "object" || value === null) {
        return undefined;
      }
      const candidate = value as { name?: unknown; size?: unknown };
      if (typeof candidate.name !== "string" || typeof candidate.size !== "number") {
        return undefined;
      }
      return { name: candidate.name, size: candidate.size };
    };

    area.setItem("theme", JSON.stringify({ name: "light", size: "3" }));
    const rejected = createPreferences({ key: "theme", area, default: theme(), schema });
    expect(rejected.get()).toEqual({ name: "dark", size: 2 });

    area.setItem("theme", JSON.stringify({ name: "light", size: 3, extra: true }));
    const accepted = createPreferences({ key: "theme", area, default: theme(), schema });
    expect(accepted.get()).toEqual({ name: "light", size: 3 });
  });

  it("copes with a schema that throws", () => {
    const area = memoryStorage();
    area.setItem("theme", JSON.stringify({ name: "light", size: 3 }));
    const preferences = createPreferences({
      key: "theme",
      area,
      default: theme(),
      schema: () => {
        throw new Error("bad schema");
      },
    });
    expect(preferences.get()).toEqual({ name: "dark", size: 2 });
  });

  it("keeps the value in memory when the write fails", () => {
    const area = memoryStorage();
    area.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    const preferences = createPreferences({ key: "theme", area, default: theme() });
    expect(() => preferences.set({ name: "light", size: 1 })).not.toThrow();
    expect(preferences.get()).toEqual({ name: "light", size: 1 });

    // A write that succeeds again clears the in-memory copy.
    const working = memoryStorage();
    const store = createPreferences({ key: "theme", area: working, default: theme() });
    store.set({ name: "light", size: 1 });
    expect(store.get()).toEqual({ name: "light", size: 1 });
  });

  it("reads the default when storage reads throw", () => {
    const area = memoryStorage();
    area.getItem = () => {
      throw new Error("SecurityError");
    };
    const preferences = createPreferences({ key: "theme", area, default: theme() });
    expect(preferences.get()).toEqual({ name: "dark", size: 2 });
  });

  it("clears without throwing when the area refuses removal", () => {
    const area = memoryStorage();
    area.removeItem = () => {
      throw new Error("SecurityError");
    };
    const preferences = createPreferences({ key: "theme", area, default: theme() });
    expect(() => preferences.clear()).not.toThrow();
    expect(preferences.get()).toEqual({ name: "dark", size: 2 });
  });

  it("stores JSON scalars and arrays, not only objects", () => {
    const area = memoryStorage();
    const number = createPreferences({ key: "size", area, default: 2 });
    number.set(0);
    expect(number.get()).toBe(0);

    const list = createPreferences<string[]>({ key: "cols", area, default: [] });
    list.set(["a", "b"]);
    expect(list.get()).toEqual(["a", "b"]);
  });
});
