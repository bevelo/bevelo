// Where a stored string actually lives. The modules around this one decide what
// to keep and what it means; this is the only part of the domain that talks to a
// host, and it takes the host's object as an argument — a localStorage-shaped
// area, a cookie jar — so nothing here reaches for a global and a test passes a
// Map-backed one.
//
// Two decisions shape the adapters. A failed write is a value, not an exception:
// a quota refusal and storage the browser switched off are different things to a
// caller (one says "your settings are not saved", the other says "this frame has
// no storage"), and the boolean a bare try/catch returns collapses both into "no".
// And a cookie jar is a backend here rather than a special case above, because a
// cookie is the one store a server can read from the request: a preference that
// has to render on the first paint has to live where the request can see it, and
// nothing above this file should have to know that.

/**
 * The part of Web Storage a backend needs. localStorage, sessionStorage and a
 * Map wrapper in a test all fit it as they are.
 * @experimental
 */
export interface StringStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Why a write did not happen. "quota" is a storage that is full, or a cookie past
 * the browser's per-cookie ceiling; "unavailable" is a storage that will not take
 * writes at all — a read-only area, a sandboxed frame, a privacy mode.
 * @experimental
 */
export type WriteFailure = "quota" | "unavailable";

/**
 * What a write or a removal did. The refusal is a value so a caller can tell the
 * user their settings are not saved without a try/catch around every set.
 * @experimental
 */
export type BackendWrite =
  | { readonly kind: "written" }
  | { readonly kind: "refused"; readonly reason: WriteFailure };

/**
 * Where strings are kept.
 *
 * read answers null for a missing key and for a backend that refuses to be read:
 * from above, a storage that cannot be read holds nothing, and a throw during a
 * render is worse than a default.
 * @experimental
 */
export interface StorageBackend {
  read(key: string): string | null;
  write(key: string, value: string): BackendWrite;
  remove(key: string): BackendWrite;
}

/**
 * Which failure a host's exception means.
 *
 * A quota refusal has two names across engines and two numeric codes, so both
 * the name and the code are read. Anything else is
 * "unavailable": telling a user their storage is full when it is switched off is
 * the worse of the two guesses.
 */
function failureOf(error: unknown): WriteFailure {
  if (typeof error !== "object" || error === null) {
    return "unavailable";
  }
  const fields = error as { readonly name?: unknown; readonly code?: unknown };
  const name = typeof fields.name === "string" ? fields.name : "";
  const code = typeof fields.code === "number" ? fields.code : 0;
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED" || code === 22 || code === 1014
    ? "quota"
    : "unavailable";
}

/**
 * What a memory backend may be told.
 * @experimental
 */
export interface MemoryBackendOptions {
  /**
   * The characters allowed across every key and value together; omitted means no
   * ceiling. A write that would cross it is refused as a quota, which is what a
   * test needs to exercise the path a full localStorage takes.
   */
  readonly quota?: number;
}

/**
 * A backend that lives for the session, for a test and for a host with no storage
 * at all.
 *
 * The quota is characters rather than bytes because it stands in for the browser's
 * limit, not for a measurement: the point is that a write can fail, and a test
 * should be able to make one fail on purpose. A quota that is not a finite
 * non-negative number is no quota, rather than a ceiling of NaN that refuses
 * everything.
 * @experimental
 */
export function memoryBackend(options: MemoryBackendOptions = {}): StorageBackend {
  const data = new Map<string, string>();
  const quota =
    options.quota !== undefined && Number.isFinite(options.quota) && options.quota >= 0
      ? options.quota
      : undefined;

  const size = (): number => {
    let total = 0;
    for (const [key, value] of data) {
      total += key.length + value.length;
    }
    return total;
  };

  return {
    read(key: string): string | null {
      return data.get(key) ?? null;
    },
    write(key: string, value: string): BackendWrite {
      if (quota !== undefined) {
        const previous = data.get(key);
        const kept = previous === undefined ? 0 : key.length + previous.length;
        if (size() - kept + key.length + value.length > quota) {
          return { kind: "refused", reason: "quota" };
        }
      }
      data.set(key, value);
      return { kind: "written" };
    },
    remove(key: string): BackendWrite {
      data.delete(key);
      return { kind: "written" };
    },
  };
}

/**
 * A backend over a localStorage-shaped object, which is also how a host passes
 * its own storage in.
 *
 * Every call is guarded, because the object is the host's: a privacy mode that
 * exposes localStorage and throws on the first read is a real configuration, and
 * the domain promises that a storage failure is a value rather than an exception
 * in the middle of a render.
 * @experimental
 */
export function storageBackend(area: StringStorage): StorageBackend {
  return {
    read(key: string): string | null {
      try {
        const value: unknown = area.getItem(key);
        // A host object that answers with a number is a host bug: reading it
        // would keep something its writer never wrote.
        return typeof value === "string" ? value : null;
      } catch {
        return null;
      }
    },
    write(key: string, value: string): BackendWrite {
      try {
        area.setItem(key, value);
        return { kind: "written" };
      } catch (error) {
        return { kind: "refused", reason: failureOf(error) };
      }
    },
    remove(key: string): BackendWrite {
      try {
        area.removeItem(key);
        return { kind: "written" };
      } catch (error) {
        return { kind: "refused", reason: failureOf(error) };
      }
    },
  };
}

/**
 * The two cookie operations a browser exposes, as an object.
 *
 * document.cookie is a string property rather than a pair of methods, and the
 * request's Cookie header is a string too, so a jar is the shape a host can
 * implement for both sides: read the whole header, write one Set-Cookie line.
 * @experimental
 */
export interface CookieJar {
  /** Everything already written, the way document.cookie reads it. */
  readonly header: () => string;
  /** One Set-Cookie line, the way assigning to document.cookie works. */
  readonly write: (cookie: string) => void;
}

/**
 * What a cookie backend is written with. The defaults are the ones a preference
 * wants: site-wide, a year, and lax so a third-party frame cannot read it.
 * @experimental
 */
export interface CookieBackendOptions {
  /** The path that sends the cookie; defaults to "/". */
  readonly path?: string;
  /** How long the cookie lasts, in seconds; defaults to a year. */
  readonly maxAge?: number;
  /** Whether other sites' requests send the cookie; defaults to "lax". */
  readonly sameSite?: "strict" | "lax" | "none";
  /** Whether only HTTPS requests send the cookie; defaults to false. */
  readonly secure?: boolean;
  /** The domain that sends the cookie; omitted means the page's own host. */
  readonly domain?: string;
  /**
   * The ceiling for a name and value together, in characters; defaults to 4096,
   * the browser's own per-cookie limit. A longer value is refused as a quota
   * rather than silently dropped by the browser.
   */
  readonly maxBytes?: number;
}

/** The value of one cookie in a header, or null. */
function cookieValue(header: string, name: string): string | null {
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at < 0) {
      continue;
    }
    if (part.slice(0, at).trim() !== name) {
      continue;
    }
    try {
      return decodeURIComponent(part.slice(at + 1).trim());
    } catch {
      // A raw percent the writer never escaped: not a value this adapter wrote.
      return null;
    }
  }
  return null;
}

/**
 * A backend over a cookie jar.
 *
 * The name and the value are URI-encoded, because a cookie header has three
 * separators in it (a semicolon, an equals sign and the space after the semicolon)
 * and a stored value may contain all three. Reading a cookie from a request
 * header is the reason this backend exists: the server renders the stored value
 * on the first paint, and the browser then reads the same cookie the request saw.
 * @experimental
 */
export function cookieBackend(jar: CookieJar, options: CookieBackendOptions = {}): StorageBackend {
  const path = options.path ?? "/";
  const maxAge = options.maxAge ?? 31_536_000;
  const sameSite = options.sameSite ?? "lax";
  const maxBytes = options.maxBytes ?? 4096;

  const line = (name: string, value: string, age: number): string => {
    const parts = [name + "=" + value, "path=" + path, "max-age=" + String(age), "samesite=" + sameSite];
    if (options.domain !== undefined) {
      parts.push("domain=" + options.domain);
    }
    if (options.secure === true) {
      parts.push("secure");
    }
    return parts.join("; ");
  };

  const write = (name: string, value: string, age: number): BackendWrite => {
    try {
      jar.write(line(name, value, age));
      return { kind: "written" };
    } catch {
      return { kind: "refused", reason: "unavailable" };
    }
  };

  return {
    read(key: string): string | null {
      try {
        return cookieValue(jar.header(), encodeURIComponent(key));
      } catch {
        return null;
      }
    },
    write(key: string, value: string): BackendWrite {
      const name = encodeURIComponent(key);
      const encoded = encodeURIComponent(value);
      if (name.length + encoded.length > maxBytes) {
        return { kind: "refused", reason: "quota" };
      }
      return write(name, encoded, maxAge);
    },
    remove(key: string): BackendWrite {
      // An empty value with max-age=0 is how a cookie is deleted; a jar cannot
      // report whether there was one, so removal always answers "written".
      return write(encodeURIComponent(key), "", 0);
    },
  };
}
