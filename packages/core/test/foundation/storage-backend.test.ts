import { describe, expect, it } from "vite-plus/test";
import {
  cookieBackend,
  memoryBackend,
  storageBackend,
  type CookieJar,
  type StringStorage,
} from "../../src/foundation/storage/backend";

/** A localStorage-shaped object, with whatever the test needs to break. */
function area(overrides: Partial<StringStorage> = {}): StringStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
    ...overrides,
  };
}

/** The exceptions a browser throws, by the spellings the adapter reads. */
const quotaByName = Object.assign(new Error("full"), { name: "QuotaExceededError" });
const quotaByCode = Object.assign(new Error("full"), { code: 22 });
const quotaByGeckoName = Object.assign(new Error("full"), { name: "NS_ERROR_DOM_QUOTA_REACHED" });
const quotaByGeckoCode = Object.assign(new Error("full"), { code: 1014 });

describe("memoryBackend", () => {
  it("reads null for a key it never saw, and round-trips a value", () => {
    const backend = memoryBackend();
    expect(backend.read("a")).toBeNull();
    expect(backend.write("a", "1")).toEqual({ kind: "written" });
    expect(backend.read("a")).toBe("1");
    expect(backend.write("a", "2")).toEqual({ kind: "written" });
    expect(backend.read("a")).toBe("2");
    expect(backend.remove("a")).toEqual({ kind: "written" });
    expect(backend.read("a")).toBeNull();
  });

  it("removing a key that is not there is still a write that happened", () => {
    expect(memoryBackend().remove("never")).toEqual({ kind: "written" });
  });

  it("refuses a write past its quota, and frees the room on removal", () => {
    const backend = memoryBackend({ quota: 6 });
    expect(backend.write("a", "12345")).toEqual({ kind: "written" });
    expect(backend.write("b", "1")).toEqual({ kind: "refused", reason: "quota" });
    expect(backend.read("b")).toBeNull();
    backend.remove("a");
    expect(backend.write("b", "1")).toEqual({ kind: "written" });
  });

  it("counts the overwritten value once, not twice", () => {
    const backend = memoryBackend({ quota: 6 });
    backend.write("a", "12345");
    expect(backend.write("a", "123456")).toEqual({ kind: "refused", reason: "quota" });
    expect(backend.read("a")).toBe("12345");
  });

  it("treats zero as a quota and a negative, NaN or infinite quota as none", () => {
    const none = memoryBackend({ quota: 0 });
    expect(none.write("", "")).toEqual({ kind: "written" });
    expect(none.write("b", "x")).toEqual({ kind: "refused", reason: "quota" });

    for (const quota of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const backend = memoryBackend({ quota });
      expect(backend.write("a", "a long value")).toEqual({ kind: "written" });
    }
  });
});

describe("storageBackend", () => {
  it("reads and writes through the area as it is", () => {
    const fake = area();
    const backend = storageBackend(fake);
    expect(backend.read("a")).toBeNull();
    expect(backend.write("a", "1")).toEqual({ kind: "written" });
    expect(backend.read("a")).toBe("1");
    expect(backend.remove("a")).toEqual({ kind: "written" });
    expect(backend.read("a")).toBeNull();
  });

  it("reads a thrown read as nothing stored", () => {
    const throwing = area({
      getItem: () => {
        throw new Error("SecurityError");
      },
    });
    expect(storageBackend(throwing).read("a")).toBeNull();
  });

  it("reads a host that answers with a number as nothing stored", () => {
    const hostile = area({ getItem: () => 42 as unknown as string });
    expect(storageBackend(hostile).read("a")).toBeNull();
  });

  it("tells a quota refusal from an unavailable area by name, code, or nothing", () => {
    for (const error of [quotaByName, quotaByCode, quotaByGeckoName, quotaByGeckoCode]) {
      const backend = storageBackend(
        area({
          setItem: () => {
            throw error;
          },
        }),
      );
      expect(backend.write("a", "1")).toEqual({ kind: "refused", reason: "quota" });
    }

    // A plain object with the quota code but no name, and one whose code is a
    // string: both are host objects rather than Errors, and both are read.
    expect(
      storageBackend(area({
        setItem: () => {
          throw { code: 22 };
        },
      })).write("a", "1"),
    ).toEqual({ kind: "refused", reason: "quota" });
    expect(
      storageBackend(area({
        setItem: () => {
          throw { code: "22" };
        },
      })).write("a", "1"),
    ).toEqual({ kind: "refused", reason: "unavailable" });

    for (const error of [new Error("read only"), "a string", 42, null]) {
      const backend = storageBackend(
        area({
          setItem: () => {
            throw error;
          },
        }),
      );
      expect(backend.write("a", "1")).toEqual({ kind: "refused", reason: "unavailable" });
    }
  });

  it("tells a refused removal apart from a successful one", () => {
    const backend = storageBackend(
      area({
        removeItem: () => {
          throw quotaByName;
        },
      }),
    );
    expect(backend.remove("a")).toEqual({ kind: "refused", reason: "quota" });
  });
});

/** A cookie jar that records the lines it was given. */
function jar(header: string | (() => string)): { jar: CookieJar; writes: string[] } {
  const writes: string[] = [];
  return {
    writes,
    jar: {
      header: typeof header === "string" ? () => header : header,
      write: (cookie) => {
        writes.push(cookie);
      },
    },
  };
}

describe("cookieBackend", () => {
  it("writes the preference-shaped cookie by default", () => {
    const { jar: cookies, writes } = jar("");
    expect(cookieBackend(cookies).write("theme", "dark")).toEqual({ kind: "written" });
    expect(writes).toEqual(["theme=dark; path=/; max-age=31536000; samesite=lax"]);
  });

  it("encodes the name and the value so a separator in either survives", () => {
    const { jar: cookies, writes } = jar("");
    const backend = cookieBackend(cookies);
    expect(backend.write("ui kit:theme", "a b=c;d")).toEqual({ kind: "written" });
    expect(writes).toEqual(["ui%20kit%3Atheme=a%20b%3Dc%3Bd; path=/; max-age=31536000; samesite=lax"]);

    const read = jar("ui%20kit%3Atheme=a%20b%3Dc%3Bd").jar;
    expect(cookieBackend(read).read("ui kit:theme")).toBe("a b=c;d");
  });

  it("writes every option it is given, and only then", () => {
    const { jar: cookies, writes } = jar("");
    cookieBackend(cookies, {
      path: "/app",
      maxAge: 60,
      sameSite: "strict",
      secure: true,
      domain: "example.com",
    }).write("theme", "dark");
    expect(writes).toEqual([
      "theme=dark; path=/app; max-age=60; samesite=strict; domain=example.com; secure",
    ]);
  });

  it("reads one cookie out of many, by exact name", () => {
    const backend = cookieBackend(jar("a=1; theme=dark; theme-dark=light; b").jar);
    expect(backend.read("theme")).toBe("dark");
    expect(backend.read("the")).toBeNull();
    expect(backend.read("missing")).toBeNull();
    expect(backend.read("b")).toBeNull();
  });

  it("reads an empty value as an empty string, not as absence", () => {
    expect(cookieBackend(jar("theme=").jar).read("theme")).toBe("");
  });

  it("reads a malformed escape as nothing stored", () => {
    expect(cookieBackend(jar("theme=%E0%A4%A").jar).read("theme")).toBeNull();
  });

  it("reads a jar whose header throws as nothing stored", () => {
    const backend = cookieBackend(
      jar(() => {
        throw new Error("no document");
      }).jar,
    );
    expect(backend.read("theme")).toBeNull();
  });

  it("refuses an oversized value as a quota, without writing", () => {
    const { jar: cookies, writes } = jar("");
    const backend = cookieBackend(cookies, { maxBytes: 6 });
    expect(backend.write("ab", "12345")).toEqual({ kind: "refused", reason: "quota" });
    expect(writes).toEqual([]);
    expect(backend.write("ab", "1234")).toEqual({ kind: "written" });
  });

  it("defaults to the browser's 4096-character ceiling", () => {
    const { jar: cookies, writes } = jar("");
    const backend = cookieBackend(cookies);
    expect(backend.write("a", "x".repeat(5000))).toEqual({ kind: "refused", reason: "quota" });
    expect(writes).toEqual([]);
    expect(backend.write("a", "x".repeat(4000))).toEqual({ kind: "written" });
  });

  it("removes by writing an empty value that expires at once", () => {
    const { jar: cookies, writes } = jar("");
    expect(cookieBackend(cookies).remove("theme")).toEqual({ kind: "written" });
    expect(writes).toEqual(["theme=; path=/; max-age=0; samesite=lax"]);
  });

  it("refuses when the jar refuses the write", () => {
    const backend = cookieBackend({
      header: () => "",
      write: () => {
        throw new Error("no document");
      },
    });
    expect(backend.write("theme", "dark")).toEqual({ kind: "refused", reason: "unavailable" });
    expect(backend.remove("theme")).toEqual({ kind: "refused", reason: "unavailable" });
  });
});
