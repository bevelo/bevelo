// Deterministic key hashing and filter matching, with zero mutation of caller inputs.
import { isEntryStale } from "./policy";
import type {
  MutationFilter,
  MutationFilterRecord,
  QueryFilter,
  QueryFilterRecord,
  QueryKey,
} from "./types";

/** Checks whether `value` is a plain JSON-style record object. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value) as object | null;
  return proto === Object.prototype || proto === null;
}

function normalizeForKey(val: unknown): unknown {
  if (val === null || typeof val !== "object") return val;

  if (Array.isArray(val)) {
    const len = val.length;
    let copy: unknown[] | undefined;
    for (let i = 0; i < len; i += 1) {
      const item = val[i];
      const next = normalizeForKey(item);
      if (copy !== undefined) {
        copy[i] = next;
      } else if (!Object.is(next, item)) {
        copy = new Array(len);
        for (let j = 0; j < i; j += 1) {
          copy[j] = val[j];
        }
        copy[i] = next;
      }
    }
    return copy ?? val;
  }

  if (!isPlainObject(val)) return val;

  const keys = Object.keys(val);
  const len = keys.length;
  if (len === 0) return val;
  if (len === 1) {
    const k0 = keys[0]!;
    const v0 = val[k0];
    const next0 = normalizeForKey(v0);
    return Object.is(next0, v0) ? val : { [k0]: next0 };
  }

  let sorted = true;
  for (let i = 1; i < len; i += 1) {
    if (keys[i - 1]! > keys[i]!) {
      sorted = false;
      break;
    }
  }

  if (sorted) {
    let out: Record<string, unknown> | undefined;
    for (let i = 0; i < len; i += 1) {
      const k = keys[i]!;
      const v = val[k];
      const next = normalizeForKey(v);
      if (out !== undefined) {
        out[k] = next;
      } else if (!Object.is(next, v)) {
        out = {};
        for (let j = 0; j < i; j += 1) {
          const prevK = keys[j]!;
          out[prevK] = val[prevK];
        }
        out[k] = next;
      }
    }
    return out ?? val;
  }

  keys.sort();
  const out: Record<string, unknown> = {};
  for (let i = 0; i < len; i += 1) {
    const k = keys[i]!;
    out[k] = normalizeForKey(val[k]);
  }
  return out;
}

function isSimpleJsonString(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x22 || code === 0x5c || (code >= 0xd800 && code <= 0xdfff)) {
      return false;
    }
  }
  return true;
}

function fastJsonScalar(value: unknown): string | undefined {
  if (typeof value === "string") {
    return isSimpleJsonString(value) ? `"${value}"` : undefined;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? (value === 0 ? "0" : String(value)) : "null";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (value === null) {
    return "null";
  }
  return undefined;
}

function fastJsonPrimitive(value: unknown): string | undefined {
  return value === undefined ? "null" : fastJsonScalar(value);
}

function stringifySimplePlainObject(obj: Record<string, unknown>): string | undefined {
  const keys = Object.keys(obj);
  const len = keys.length;
  if (len === 0) return "{}";
  if (len === 2) {
    if (keys[0]! > keys[1]!) {
      const tmp = keys[0]!;
      keys[0] = keys[1]!;
      keys[1] = tmp;
    }
  } else if (len === 3) {
    if (keys[0]! > keys[1]!) {
      const tmp = keys[0]!;
      keys[0] = keys[1]!;
      keys[1] = tmp;
    }
    if (keys[1]! > keys[2]!) {
      const tmp = keys[1]!;
      keys[1] = keys[2]!;
      keys[2] = tmp;
    }
    if (keys[0]! > keys[1]!) {
      const tmp = keys[0]!;
      keys[0] = keys[1]!;
      keys[1] = tmp;
    }
  } else if (len > 3) {
    let sorted = true;
    for (let i = 1; i < len; i += 1) {
      if (keys[i - 1]! > keys[i]!) {
        sorted = false;
        break;
      }
    }
    if (!sorted) keys.sort();
  }
  let body = "";
  for (let i = 0; i < len; i += 1) {
    const k = keys[i]!;
    if (!isSimpleJsonString(k)) return undefined;
    const v = obj[k];
    if (v === undefined) continue;
    const valStr = fastJsonScalar(v);
    if (valStr === undefined) return undefined;
    body = body === "" ? `"${k}":${valStr}` : `${body},"${k}":${valStr}`;
  }
  return `{${body}}`;
}

/**
 * Serializes a `QueryKey` into a deterministic hash string by sorting plain
 * object keys recursively. Object property order never affects cache identity.
 */
export function serializeKey(key: QueryKey): string {
  const len = key.length;
  if (len === 1) {
    const p0 = fastJsonPrimitive(key[0]);
    if (p0 !== undefined) return `[${p0}]`;
  } else if (len === 2) {
    const p0 = fastJsonPrimitive(key[0]);
    if (p0 !== undefined) {
      const k1 = key[1];
      const p1 = fastJsonPrimitive(k1);
      if (p1 !== undefined) return `[${p0},${p1}]`;
      if (isPlainObject(k1)) {
        const objStr = stringifySimplePlainObject(k1);
        if (objStr !== undefined) return `[${p0},${objStr}]`;
      }
    }
  } else if (len === 3) {
    const p0 = fastJsonPrimitive(key[0]);
    if (p0 !== undefined) {
      const p1 = fastJsonPrimitive(key[1]);
      if (p1 !== undefined) {
        const p2 = fastJsonPrimitive(key[2]);
        if (p2 !== undefined) return `[${p0},${p1},${p2}]`;
      }
    }
  }
  for (let i = 0; i < len; i += 1) {
    const item = key[i];
    if (
      item !== null &&
      typeof item !== "string" &&
      typeof item !== "number" &&
      typeof item !== "boolean"
    ) {
      return JSON.stringify(normalizeForKey(key));
    }
  }
  return JSON.stringify(key);
}

/** Deep prefix comparison between a candidate value and a filter pattern. */
export function partialMatchValue(target: unknown, pattern: unknown): boolean {
  if (Object.is(target, pattern)) return true;
  if (typeof target !== typeof pattern) return false;
  if (target === null || pattern === null) return false;

  if (Array.isArray(target) && Array.isArray(pattern)) {
    if (pattern.length > target.length) return false;
    for (let i = 0; i < pattern.length; i += 1) {
      if (!partialMatchValue(target[i], pattern[i])) return false;
    }
    return true;
  }

  if (isPlainObject(target) && isPlainObject(pattern)) {
    for (const key of Object.keys(pattern)) {
      if (!Object.prototype.hasOwnProperty.call(target, key)) return false;
      if (!partialMatchValue(target[key], pattern[key])) return false;
    }
    return true;
  }

  return false;
}

/** Returns true when `target` begins with `prefix` under structural matching. */
export function keyStartsWith(target: QueryKey, prefix: QueryKey): boolean {
  return partialMatchValue(target, prefix);
}

/** Evaluates whether a query record matches a `QueryFilter`. */
export function matchesQueryFilter(
  record: QueryFilterRecord,
  filter: QueryFilter | undefined,
  now: number,
  precomputedExactHash?: string,
): boolean {
  if (!filter) return true;

  const {
    queryKey,
    exact = false,
    type = "all",
    stale,
    fetchPhase,
    predicate,
  } = filter;

  if (queryKey !== undefined) {
    if (exact) {
      if (record.queryHash !== (precomputedExactHash ?? serializeKey(queryKey))) return false;
    } else if (!keyStartsWith(record.queryKey, queryKey)) {
      return false;
    }
  }

  if (type === "active" && record.observerCount === 0) return false;
  if (type === "inactive" && record.observerCount > 0) return false;

  if (stale !== undefined) {
    const entryIsStale = isEntryStale(record.state, record.staleTime ?? 0, now);
    if (entryIsStale !== stale) return false;
  }

  if (fetchPhase !== undefined && record.state.fetchPhase !== fetchPhase) return false;

  if (predicate && !predicate(record)) return false;

  return true;
}

/** Evaluates whether a mutation record matches a `MutationFilter`. */
export function matchesMutationFilter(
  record: MutationFilterRecord,
  filter: MutationFilter | undefined,
  precomputedExactHash?: string,
): boolean {
  if (!filter) return true;

  const { mutationKey, exact = false, status, predicate } = filter;

  if (mutationKey !== undefined) {
    if (record.mutationKey === undefined) return false;
    if (exact) {
      const recordHash = record.mutationHash ?? serializeKey(record.mutationKey);
      const targetHash = precomputedExactHash ?? serializeKey(mutationKey);
      if (recordHash !== targetHash) return false;
    } else if (!keyStartsWith(record.mutationKey, mutationKey)) {
      return false;
    }
  }

  if (status !== undefined && record.state.status !== status) return false;

  if (predicate && !predicate(record)) return false;

  return true;
}
