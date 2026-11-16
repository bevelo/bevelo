import { describe, expect, it } from "vite-plus/test";
import {
  keyPrefix,
  keyWithin,
  namespacedKey,
  namespaceOf,
} from "../../src/foundation/storage/key";

describe("namespacedKey", () => {
  it("joins a namespace and a key with the separator", () => {
    expect(namespacedKey("theme", "color-scheme")).toBe("theme:color-scheme");
  });

  it("cannot be collided by a part that contains the separator", () => {
    const one = namespacedKey("a", "b:c");
    const two = namespacedKey("a:b", "c");
    expect(one).not.toBe(two);
    expect(one).toBe("a:b%3Ac");
    expect(two).toBe("a%3Ab:c");

    // The prefix of one namespace is never a prefix of the other's keys: that is
    // what an enumeration over a namespace depends on.
    expect(one.startsWith(keyPrefix("a:b"))).toBe(false);
    expect(two.startsWith(keyPrefix("a"))).toBe(false);
  });

  it("escapes a percent, so an escaped-looking key stays one key", () => {
    expect(namespacedKey("a", "%3A")).toBe("a:%253A");
    expect(namespacedKey("a", "100%")).toBe("a:100%25");
    expect(namespacedKey("a", "%3A")).not.toBe(namespacedKey("a", ":"));
  });

  it("keeps the empty namespace and the empty key distinct", () => {
    expect(namespacedKey("", "key")).toBe(":key");
    expect(namespacedKey("ns", "")).toBe("ns:");
    expect(namespacedKey("", "")).toBe(":");
  });

  it("keeps unicode and emoji as they are", () => {
    expect(namespacedKey("thème", "couleur-🎨")).toBe("thème:couleur-🎨");
  });
});

describe("keyPrefix", () => {
  it("is the namespace and the separator", () => {
    expect(keyPrefix("theme")).toBe("theme:");
  });

  it("matches every key of its namespace and no key of another", () => {
    const prefix = keyPrefix("theme");
    expect(namespacedKey("theme", "dark").startsWith(prefix)).toBe(true);
    expect(namespacedKey("theme:dark", "x").startsWith(prefix)).toBe(false);
    expect(namespacedKey("the", "x").startsWith(prefix)).toBe(false);
  });
});

describe("namespaceOf", () => {
  it("recovers the namespace it wrote", () => {
    expect(namespaceOf(namespacedKey("a:b", "c:d%"))).toBe("a:b");
    expect(namespaceOf("a:plain")).toBe("a");
    expect(namespaceOf(":key")).toBe("");
    expect(namespaceOf("ns:")).toBe("ns");
  });

  it("answers undefined when there is no namespace", () => {
    expect(namespaceOf("plain")).toBeUndefined();
    expect(namespaceOf("")).toBeUndefined();
  });

  it("answers undefined for a percent that is not one of its escapes", () => {
    expect(namespaceOf("a%20b:key")).toBeUndefined();
    expect(namespaceOf("100%:key")).toBeUndefined();
  });
});

describe("keyWithin", () => {
  it("round-trips with namespacedKey", () => {
    for (const [namespace, key] of [
      ["a", "b"],
      ["a:b", "c:d"],
      ["", "key"],
      ["ns", ""],
      ["thème", "🎨"],
      ["100%", "%3A"],
    ] as const) {
      expect(keyWithin(namespacedKey(namespace, key), namespace)).toBe(key);
    }
  });

  it("answers undefined for another namespace", () => {
    expect(keyWithin(namespacedKey("a", "b"), "a:b")).toBeUndefined();
    expect(keyWithin("plain", "a")).toBeUndefined();
  });

  it("answers an empty string for an empty key, which is a key", () => {
    expect(keyWithin("ns:", "ns")).toBe("");
  });
});
