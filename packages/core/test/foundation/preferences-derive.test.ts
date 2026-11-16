import { describe, expect, it } from "vite-plus/test";
import { decidePointer } from "../../src/foundation/preferences/pointer";
import {
  COLOR_SCHEME_VALUES,
  colorSchemeDefinition,
  decideColorScheme,
  systemColorScheme,
} from "../../src/foundation/preferences/color-scheme";
import { createPreferenceStore } from "../../src/foundation/preferences/store";
import { memoryBackend } from "../../src/foundation/storage/backend";

describe("decidePointer", () => {
  it("assumes a mouse when the host could not ask", () => {
    expect(decidePointer()).toEqual({
      precision: "fine",
      kind: "fine",
      hover: true,
      source: "fallback",
    });
    expect(decidePointer({})).toEqual(decidePointer());
  });

  it("believes the primary pointer over any-pointer", () => {
    expect(decidePointer({ pointer: "coarse", anyPointer: "fine", hover: false })).toEqual({
      precision: "coarse",
      kind: "coarse",
      hover: false,
      source: "primary",
    });
    expect(decidePointer({ pointer: "fine", anyPointer: "coarse" })).toMatchObject({
      precision: "fine",
      kind: "fine",
      source: "primary",
    });
  });

  it("falls back to any-pointer when only that is known", () => {
    expect(decidePointer({ anyPointer: "coarse" })).toEqual({
      precision: "coarse",
      kind: "coarse",
      hover: true,
      source: "any",
    });
    expect(decidePointer({ anyPointer: "none" })).toMatchObject({
      precision: "none",
      kind: "fine",
      source: "any",
    });
  });

  it("keeps a device with no pointer on the mouse rules", () => {
    expect(decidePointer({ pointer: "none", hover: false })).toEqual({
      precision: "none",
      kind: "fine",
      hover: false,
      source: "primary",
    });
  });

  it("lets the primary hover answer win, and falls back to any-hover", () => {
    expect(decidePointer({ hover: false, anyHover: true }).hover).toBe(false);
    expect(decidePointer({ hover: true, anyHover: false }).hover).toBe(true);
    expect(decidePointer({ anyHover: false }).hover).toBe(false);
    expect(decidePointer({ pointer: "coarse", hover: true }).hover).toBe(true);
  });
});

describe("systemColorScheme", () => {
  it("reads a feature that matched, and a feature that did not", () => {
    expect(systemColorScheme({ prefersDark: true })).toBe("dark");
    expect(systemColorScheme({ prefersDark: false })).toBe("light");
    expect(systemColorScheme({ prefersLight: true })).toBe("light");
    expect(systemColorScheme({ prefersLight: false })).toBe("dark");
  });

  it("answers unknown for nothing asked, and for a set of answers that cannot both hold", () => {
    expect(systemColorScheme()).toBe("unknown");
    expect(systemColorScheme({})).toBe("unknown");
    expect(systemColorScheme({ prefersDark: true, prefersLight: true })).toBe("unknown");
    expect(systemColorScheme({ prefersDark: false, prefersLight: false })).toBe("unknown");
  });
});

describe("decideColorScheme", () => {
  it("keeps an explicit choice, with the system answer still visible", () => {
    expect(decideColorScheme("light", { prefersDark: true })).toEqual({
      preference: "light",
      system: "dark",
      resolved: "light",
      source: "preference",
      pending: false,
    });
    expect(decideColorScheme("dark")).toMatchObject({
      system: "unknown",
      resolved: "dark",
      source: "preference",
      pending: false,
    });
  });

  it("resolves system to what the system says, and says it came from the system", () => {
    expect(decideColorScheme("system", { prefersDark: true })).toEqual({
      preference: "system",
      system: "dark",
      resolved: "dark",
      source: "system",
      pending: false,
    });
    expect(decideColorScheme("system", { prefersDark: false })).toMatchObject({
      resolved: "light",
      source: "system",
      pending: false,
    });
  });

  it("marks system as pending when the system has not answered", () => {
    expect(decideColorScheme("system")).toEqual({
      preference: "system",
      system: "unknown",
      resolved: "unknown",
      source: "system",
      pending: true,
    });
    expect(decideColorScheme("system", { prefersDark: true, prefersLight: true })).toMatchObject({
      resolved: "unknown",
      pending: true,
    });
  });
});

describe("colorSchemeDefinition", () => {
  it("is the system/light/dark preference, stored as itself", () => {
    const definition = colorSchemeDefinition();
    expect(definition.key).toBe("color-scheme");
    expect(definition.defaultValue).toBe("system");
    expect(definition.persist).toBe("persist");
    expect(definition.codec.encode("dark")).toBe("dark");
    expect(definition.codec.decode("dark")).toBe("dark");
    expect(definition.codec.decode("sepia")).toBeUndefined();
    expect([...COLOR_SCHEME_VALUES]).toEqual(["system", "light", "dark"]);
  });

  it("takes another key and another default", () => {
    const definition = colorSchemeDefinition({ key: "theme", defaultValue: "dark" });
    expect(definition.key).toBe("theme");
    expect(definition.defaultValue).toBe("dark");
  });

  it("works with a store, so the choice and the derivation meet", () => {
    const backend = memoryBackend();
    const store = createPreferenceStore({ definition: colorSchemeDefinition(), backend });

    store.set("dark");
    expect(backend.read("color-scheme")).toBe("dark");
    expect(decideColorScheme(store.get(), { prefersDark: false })).toMatchObject({
      resolved: "dark",
      source: "preference",
    });

    // A stored value this build cannot read is repaired, and following the system
    // is what a user gets back.
    backend.write("color-scheme", "sepia");
    const repaired = createPreferenceStore({ definition: colorSchemeDefinition(), backend });
    expect(repaired.get()).toBe("system");
    expect(decideColorScheme(repaired.get(), { prefersDark: true })).toMatchObject({
      resolved: "dark",
      source: "system",
      pending: false,
    });
  });
});
