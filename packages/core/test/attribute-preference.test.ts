// The attribute preference: a value bound to a data-* attribute, with the
// pre-paint script that writes it before the bundle runs.
import { describe, expect, it } from "vite-plus/test";
import {
  createAttributePreference,
  preferencesScript,
  type AttributePreferenceScript,
} from "../src/foundation/preferences";
import { memoryStorage } from "../src/foundation/storage";

const view = (overrides: Partial<Parameters<typeof createAttributePreference>[0]> = {}) =>
  createAttributePreference({
    key: "files-view",
    attribute: "data-view",
    values: ["list", "grid"] as const,
    defaultValue: "list",
    area: memoryStorage(),
    ...overrides,
  });

describe("createAttributePreference", () => {
  it("reads the default before anything is stored", () => {
    expect(view().get()).toBe("list");
  });

  it("round-trips a value through storage and notifies subscribers", () => {
    const preference = view();
    const seen: string[] = [];
    const stop = preference.subscribe((value) => seen.push(value));
    preference.set("grid");
    expect(preference.get()).toBe("grid");
    expect(seen).toEqual(["grid"]);
    stop();
    preference.set("list");
    expect(seen).toEqual(["grid"]);
  });

  it("refuses a value outside the list and reads a corrupt payload as the default", () => {
    const area = memoryStorage();
    const preference = view({ area });
    preference.set("mosaic");
    expect(preference.get()).toBe("list");
    area.setItem("files-view", JSON.stringify("mosaic"));
    expect(preference.get()).toBe("list");
  });

  it("maps a value to no attribute when encode answers null", () => {
    const scheme = createAttributePreference({
      key: "theme",
      attribute: "data-theme",
      values: ["system", "light", "dark"] as const,
      defaultValue: "system",
      global: true,
      area: memoryStorage(),
      encode: (value) => (value === "system" ? null : value),
    });
    expect(scheme.attributeText("system")).toBeNull();
    expect(scheme.attributeText("dark")).toBe("dark");
    expect(scheme.script.fallback).toBeNull();
    expect(scheme.script.global).toBe(true);
  });

  it("rejects a non-data attribute and a default outside the values", () => {
    expect(() =>
      createAttributePreference({
        key: "k",
        // @ts-expect-error — the template type says data-*; runtime still checks.
        attribute: "class",
        values: ["a"],
        defaultValue: "a",
        area: memoryStorage(),
      }),
    ).toThrow(/data-\*/);
    expect(() =>
      createAttributePreference({
        key: "k",
        attribute: "data-view",
        values: ["list", "grid"] as const,
        defaultValue: "mosaic" as unknown as "list",
        area: memoryStorage(),
      }),
    ).toThrow(/isn't one of/);
  });
});

describe("preferencesScript", () => {
  // No `area`: the script can only read Web Storage, so these preferences
  // pretend localStorage is theirs — the store itself falls back to memory.
  const view = () =>
    createAttributePreference({
      key: "files-view",
      attribute: "data-view",
      values: ["list", "grid"] as const,
      defaultValue: "list",
    });
  const run = (script: string, storage: Record<string, string>) => {
    const attributes = new Map<string, string | null>();
    const documentElement = {
      setAttribute: (name: string, value: string) => attributes.set(name, value),
      removeAttribute: (name: string) => attributes.set(name, null),
    };
    const localStorage = {
      getItem: (key: string) => storage[key] ?? null,
    };
    const fn = new Function("document", "localStorage", "sessionStorage", script);
    fn({ currentScript: { parentElement: documentElement }, documentElement }, localStorage, localStorage);
    return attributes;
  };

  it("writes the stored value on the element around the script", () => {
    const script = preferencesScript([view()]);
    const attributes = run(script, { "files-view": JSON.stringify("grid") });
    expect(attributes.get("data-view")).toBe("grid");
  });

  it("writes the default when nothing valid is stored", () => {
    const script = preferencesScript([view()]);
    expect(run(script, {}).get("data-view")).toBe("list");
    expect(run(script, { "files-view": JSON.stringify("mosaic") }).get("data-view")).toBe("list");
    expect(run(script, { "files-view": "not json" }).get("data-view")).toBe("list");
  });

  it("removes the attribute for a value that encodes to null", () => {
    const scheme = createAttributePreference({
      key: "theme",
      attribute: "data-theme",
      values: ["system", "light", "dark"] as const,
      defaultValue: "system",
      global: true,
      encode: (value) => (value === "system" ? null : value),
    });
    const attributes = run(preferencesScript([scheme]), {});
    expect(attributes.get("data-theme")).toBeNull();
    const dark = run(preferencesScript([scheme]), { theme: JSON.stringify("dark") });
    expect(dark.get("data-theme")).toBe("dark");
  });

  it("puts a global preference on documentElement and a local one on the script's parent", () => {
    const local = view();
    const global = createAttributePreference({
      key: "theme",
      attribute: "data-theme",
      values: ["light", "dark"] as const,
      defaultValue: "light",
      global: true,
    });
    const script = preferencesScript([local, global]);
    // The fake documentElement collects both; the local one lands on it too in
    // this harness, so check the serialized targets instead.
    const payload = JSON.parse(
      /\}\)\((\[.*\])\)$/.exec(script)?.[1] ?? "[]",
    ) as AttributePreferenceScript[];
    expect(payload).toHaveLength(2);
    expect(payload[0]!.global).toBe(false);
    expect(payload[1]!.global).toBe(true);
    expect(payload[1]!.storage).toBe("local");
  });
});
