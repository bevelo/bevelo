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

/**
 * Serializes a `QueryKey` into a deterministic hash string by sorting plain
 * object keys recursively. Object property order never affects cache identity.
 */
export function serializeKey(key: QueryKey): string {
  for (let i = 0; i < key.length; i += 1) {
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
): boolean {
  if (!filter) return true;

  const { mutationKey, exact = false, status, predicate } = filter;

  if (mutationKey !== undefined) {
    if (record.mutationKey === undefined) return false;
    if (exact) {
      if (serializeKey(record.mutationKey) !== serializeKey(mutationKey)) return false;
    } else if (!keyStartsWith(record.mutationKey, mutationKey)) {
      return false;
    }
  }

  if (status !== undefined && record.state.status !== status) return false;

  if (predicate && !predicate(record)) return false;

  return true;
}
