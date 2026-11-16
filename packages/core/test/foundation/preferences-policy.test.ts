import { describe, expect, it } from "vite-plus/test";
import { definePreference } from "../../src/foundation/preferences/definition";
import {
  persists,
  preferencePolicy,
  removesInvalid,
} from "../../src/foundation/preferences/policy";

const persisted = definePreference({ key: "theme", defaultValue: "system" });
const session = definePreference({ key: "filter", defaultValue: "all", persist: "session" });

describe("preferencePolicy", () => {
  it("takes the definition's lifetime and removes invalid payloads by default", () => {
    expect(preferencePolicy(persisted)).toEqual({ persistence: "persist", invalidStored: "remove" });
    expect(preferencePolicy(session)).toEqual({ persistence: "session", invalidStored: "remove" });
  });

  it("takes a store's override of either answer", () => {
    expect(preferencePolicy(persisted, { persistence: "session" })).toEqual({
      persistence: "session",
      invalidStored: "remove",
    });
    expect(preferencePolicy(session, { persistence: "persist", invalidStored: "keep" })).toEqual({
      persistence: "persist",
      invalidStored: "keep",
    });
  });
});

describe("persists", () => {
  it("is true only for a preference that outlives the tab", () => {
    expect(persists(preferencePolicy(persisted))).toBe(true);
    expect(persists(preferencePolicy(session))).toBe(false);
  });
});

describe("removesInvalid", () => {
  it("removes only a payload that was there and was rejected", () => {
    const remove = preferencePolicy(persisted);
    const keep = preferencePolicy(persisted, { invalidStored: "keep" });
    expect(removesInvalid(remove, { repair: true })).toBe(true);
    expect(removesInvalid(remove, { repair: false })).toBe(false);
    expect(removesInvalid(keep, { repair: true })).toBe(false);
    expect(removesInvalid(keep, { repair: false })).toBe(false);
  });
});
