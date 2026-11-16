import { describe, expect, it } from "vite-plus/test";
import {
  encodeEnvelope,
  readEnvelope,
} from "../../src/foundation/storage/envelope";

describe("readEnvelope", () => {
  it("reads absence as absent, and text that is not a payload as unreadable", () => {
    expect(readEnvelope(null, { version: 1, now: 0 })).toEqual({ kind: "refused", reason: "absent" });
    for (const text of ["", "not json", "42", "\"a string\"", "null", "[]", "[1,2]"]) {
      expect(readEnvelope(text, { version: 1, now: 0 })).toEqual({
        kind: "refused",
        reason: "unreadable",
      });
    }
  });

  it("tells a missing version from an invalid one", () => {
    expect(readEnvelope('{"value":1}', { version: 1, now: 0 })).toEqual({
      kind: "refused",
      reason: "version-missing",
    });
    for (const version of ["null", '\"1\"', "1.5", "0", "-1", "true"]) {
      expect(readEnvelope('{"version":' + version + ',"value":1}', { version: 1, now: 0 })).toEqual({
        kind: "refused",
        reason: "version-invalid",
      });
    }
  });

  it("refuses a payload from a newer build rather than guessing", () => {
    expect(readEnvelope('{"version":3,"value":{"a":1}}', { version: 2, now: 0 })).toEqual({
      kind: "refused",
      reason: "newer",
      version: 3,
    });
    // The version is the one it knew, so a message can name it.
    expect(readEnvelope('{"version":2,"value":1}', { version: 2, now: 0 })).toEqual({
      kind: "value",
      version: 2,
      value: 1,
    });
  });

  it("reads a value with no expiry, and one with an expiry", () => {
    expect(readEnvelope('{"version":1,"value":{"theme":"dark"}}', { version: 1, now: 0 })).toEqual({
      kind: "value",
      version: 1,
      value: { theme: "dark" },
    });
    expect(readEnvelope('{"version":1,"value":1,"expiresAt":100}', { version: 1, now: 99 })).toEqual({
      kind: "value",
      version: 1,
      value: 1,
      expiresAt: 100,
    });
  });

  it("expires at the instant itself, not a millisecond later", () => {
    const payload = '{"version":1,"value":1,"expiresAt":100}';
    expect(readEnvelope(payload, { version: 1, now: 99 })).toMatchObject({ kind: "value" });
    expect(readEnvelope(payload, { version: 1, now: 100 })).toEqual({
      kind: "refused",
      reason: "expired",
      version: 1,
    });
    expect(readEnvelope(payload, { version: 1, now: 101 })).toEqual({
      kind: "refused",
      reason: "expired",
      version: 1,
    });
  });

  it("reads an expiry that is not an instant as unreadable, not as eternal", () => {
    for (const expiry of ["null", '\"100\"', "true", "[]"]) {
      expect(
        readEnvelope('{"version":1,"value":1,"expiresAt":' + expiry + "}", { version: 1, now: 0 }),
      ).toEqual({ kind: "refused", reason: "unreadable" });
    }
  });

  it("does not care about extra fields", () => {
    expect(readEnvelope('{"version":1,"value":1,"writtenBy":"test"}', { version: 1, now: 0 })).toEqual({
      kind: "value",
      version: 1,
      value: 1,
    });
  });
});

describe("encodeEnvelope", () => {
  it("round-trips through readEnvelope", () => {
    const text = encodeEnvelope({ theme: "dark" }, { version: 2 });
    expect(text).toBe('{"version":2,"value":{"theme":"dark"}}');
    expect(readEnvelope(text ?? null, { version: 2, now: 0 })).toEqual({
      kind: "value",
      version: 2,
      value: { theme: "dark" },
    });
  });

  it("writes no expiry field when there is no expiry", () => {
    const text = encodeEnvelope(1, { version: 1 });
    expect(text).not.toContain("expiresAt");
    expect(encodeEnvelope(1, { version: 1, expiresAt: 50 })).toBe(
      '{"version":1,"value":1,"expiresAt":50}',
    );
  });

  it("answers undefined for a value JSON cannot carry", () => {
    const circular: { self?: unknown } = {};
    circular.self = circular;
    expect(encodeEnvelope(circular, { version: 1 })).toBeUndefined();
    expect(encodeEnvelope(10n, { version: 1 })).toBeUndefined();
    expect(encodeEnvelope(undefined, { version: 1 })).toBeUndefined();
  });

  it("keeps JSON scalars, arrays and nulls", () => {
    expect(readEnvelope(encodeEnvelope([1, "a"], { version: 1 }) ?? null, { version: 1, now: 0 })).toEqual({
      kind: "value",
      version: 1,
      value: [1, "a"],
    });
    expect(readEnvelope(encodeEnvelope(null, { version: 1 }) ?? null, { version: 1, now: 0 })).toEqual({
      kind: "value",
      version: 1,
      value: null,
    });
  });
});
