import { describe, expect, it, vi } from "vite-plus/test";
import {
  definePreference,
  enumCodec,
  jsonCodec,
  resolvePreference,
} from "../../src/foundation/preferences/definition";

describe("jsonCodec", () => {
  it("round-trips every JSON value", () => {
    const codec = jsonCodec<unknown>();
    for (const value of [42, 0, "dark", "", true, false, null, [1, "a"], { theme: "dark" }]) {
      expect(codec.decode(codec.encode(value))).toEqual(value);
    }
  });

  it("keeps unicode and emoji as JSON text", () => {
    const codec = jsonCodec<string>();
    expect(codec.decode(codec.encode("couleur 🎨"))).toBe("couleur 🎨");
    expect(codec.encode("couleur 🎨")).toBe('"couleur 🎨"');
  });

  it("refuses to encode undefined, which has no JSON spelling", () => {
    expect(() => jsonCodec<undefined>().encode(undefined)).toThrow(/undefined/);
  });

  it("reads anything that is not JSON as no value", () => {
    const codec = jsonCodec<unknown>();
    for (const text of ["", "dark", "{oops", "undefined", "NaN", "Infinity"]) {
      expect(codec.decode(text)).toBeUndefined();
    }
  });

  it("turns NaN into null through JSON, which is what a reload sees", () => {
    const codec = jsonCodec<number>();
    expect(codec.encode(Number.NaN)).toBe("null");
    expect(codec.decode("null")).toBeNull();
  });

  it("runs the schema on the parsed value", () => {
    const schema = vi.fn((value: unknown) => (typeof value === "number" ? value : undefined));
    const codec = jsonCodec<number>(schema);
    expect(codec.decode("7")).toBe(7);
    expect(schema).toHaveBeenCalledWith(7);
    expect(codec.decode('"7"')).toBeUndefined();
  });

  it("reads a schema that throws as a rejection", () => {
    const codec = jsonCodec<number>(() => {
      throw new Error("bad schema");
    });
    expect(codec.decode("7")).toBeUndefined();
  });

  it("trusts the payload without a schema", () => {
    expect(jsonCodec<{ a: number }>().decode('{"a":1}')).toEqual({ a: 1 });
  });
});

describe("enumCodec", () => {
  it("stores the value as itself and reads only exactly that", () => {
    const codec = enumCodec(["system", "light", "dark"] as const);
    expect(codec.encode("dark")).toBe("dark");
    expect(codec.decode("dark")).toBe("dark");
    expect(codec.decode("Dark")).toBeUndefined();
    expect(codec.decode(" dark")).toBeUndefined();
    expect(codec.decode("dark ")).toBeUndefined();
    expect(codec.decode("sepia")).toBeUndefined();
  });

  it("reads every stored value as invalid when it allows none", () => {
    const codec = enumCodec([] as const);
    expect(codec.decode("")).toBeUndefined();
    expect(codec.decode("anything")).toBeUndefined();
  });

  it("does not accept the JSON-quoted spelling, which is the price of raw text", () => {
    const codec = enumCodec(["dark"] as const);
    expect(codec.decode('"dark"')).toBeUndefined();
  });
});

describe("definePreference", () => {
  it("defaults to JSON, persist and identity equality", () => {
    const preference = definePreference({ key: "color-scheme", defaultValue: "system" });
    expect(preference.codec.encode("dark")).toBe('"dark"');
    expect(preference.codec.decode('"dark"')).toBe("dark");
    // The default codec is JSON, so the raw text an enum codec would write is not
    // a value: a preference that wants raw text passes enumCodec.
    expect(preference.codec.decode("dark")).toBeUndefined();
    expect(preference.persist).toBe("persist");
    expect(preference.equals("dark", "dark")).toBe(true);

    const objectPreference = definePreference<{ a: number }>({ key: "object", defaultValue: { a: 1 } });
    expect(objectPreference.equals({ a: 1 }, { a: 1 })).toBe(false);
  });

  it("refuses an empty key, which every store would share", () => {
    expect(() => definePreference({ key: "", defaultValue: 1 })).toThrow(/key/);
  });

  it("takes the codec, equality and lifetime it is given", () => {
    const preference = definePreference<"all" | "open" | "done">({
      key: "filter",
      defaultValue: "all",
      codec: enumCodec(["all", "open", "done"] as const),
      persist: "session",
      equals: (a, b) => a === b,
    });
    expect(preference.persist).toBe("session");
    expect(preference.codec.encode("open")).toBe("open");
    expect(preference.equals("open", "open")).toBe(true);
  });
});

describe("resolvePreference", () => {
  const preference = definePreference<"system" | "light" | "dark">({
    key: "color-scheme",
    defaultValue: "system",
    codec: enumCodec(["system", "light", "dark"] as const),
  });

  it("answers the default for nothing stored, without a repair", () => {
    const resolved = resolvePreference(preference, null);
    expect(resolved).toEqual({ value: "system", stored: "absent", source: "default", repair: false });
    expect(resolved.value).toBe(preference.defaultValue);
  });

  it("answers the stored value when the codec accepts it", () => {
    expect(resolvePreference(preference, "dark")).toEqual({
      value: "dark",
      stored: "valid",
      source: "stored",
      repair: false,
    });
  });

  it("answers the default and asks for a repair when the codec rejects it", () => {
    expect(resolvePreference(preference, "sepia")).toEqual({
      value: "system",
      stored: "invalid",
      source: "default",
      repair: true,
    });
  });

  it("reads a codec that throws as a rejection, not as a crash", () => {
    const exploding = definePreference<string>({
      key: "boom",
      defaultValue: "safe",
      codec: {
        encode: (value) => value,
        decode: () => {
          throw new Error("bad decode");
        },
      },
    });
    expect(resolvePreference(exploding, "anything")).toMatchObject({
      value: "safe",
      stored: "invalid",
      repair: true,
    });
  });

  it("treats the empty string as a value when the codec says so", () => {
    const reader = definePreference<string>({
      key: "search",
      defaultValue: "start",
      codec: { encode: (value) => value, decode: (stored) => stored },
    });
    expect(resolvePreference(reader, "")).toEqual({
      value: "",
      stored: "valid",
      source: "stored",
      repair: false,
    });
  });

  it("treats undefined as the codec's rejection, not as a value", () => {
    const rejecting = definePreference<string>({
      key: "reject",
      defaultValue: "safe",
      codec: { encode: (value) => value, decode: () => undefined },
    });
    expect(resolvePreference(rejecting, "anything")).toMatchObject({
      value: "safe",
      stored: "invalid",
    });
  });

  it("answers the default for a JSON preference handed raw text", () => {
    const json = definePreference({ key: "json", defaultValue: "system" });
    expect(resolvePreference(json, "dark")).toMatchObject({ stored: "invalid", repair: true });
    expect(resolvePreference(json, '"dark"')).toMatchObject({ stored: "valid", value: "dark" });
  });
});
