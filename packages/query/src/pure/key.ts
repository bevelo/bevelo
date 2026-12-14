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
  let sorted = true;
  for (let i = 1; i < len; i += 1) {
    if (keys[i - 1]! > keys[i]!) {
      sorted = false;
      break;
    }
  }
  if (!sorted) keys.sort();
  let out: Record<string, unknown> | undefined;
  for (let i = 0; i < len; i += 1) {
    const k = keys[i]!;
    const v = val[k];
    const next = normalizeForKey(v);
    if (out !== undefined) {
      out[k] = next;
    } else if (!sorted || !Object.is(next, v)) {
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

function fastJsonScalar(value: unknown): string | undefined {
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "null";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (value === null || value === undefined) {
    return "null";
  }
  return undefined;
}

function stringifySimplePlainObject(obj: Record<string, unknown>): string | undefined {
  const keys = Object.keys(obj);
  const len = keys.length;
  if (len === 0) return "{}";
  if (len === 2 && keys[0]! > keys[1]!) {
    const tmp = keys[0]!;
    keys[0] = keys[1]!;
    keys[1] = tmp;
  } else if (len > 2) {
    keys.sort();
  }
  let body = "";
  for (let i = 0; i < len; i += 1) {
    const k = keys[i]!;
    const v = obj[k];
    if (v === undefined) continue;
    const valStr = fastJsonScalar(v);
    if (valStr === undefined) return undefined;
    const keyStr = JSON.stringify(k);
    body = body === "" ? `${keyStr}:${valStr}` : `${body},${keyStr}:${valStr}`;
  }
  return `{${body}}`;
}

/**
 * Serializes a `QueryKey` into a deterministic hash string by sorting plain
 * object keys recursively. Object property order never affects cache identity.
 */
export function serializeKey(key: QueryKey): string {
  const len = key.length;
  if (len >= 1 && len <= 3) {
    const p0 = fastJsonScalar(key[0]);
    if (p0 !== undefined) {
      if (len === 1) return `[${p0}]`;
      const k1 = key[1];
      const p1 = fastJsonScalar(k1);
      if (p1 !== undefined) {
        if (len === 2) return `[${p0},${p1}]`;
        const p2 = fastJsonScalar(key[2]);
        if (p2 !== undefined) return `[${p0},${p1},${p2}]`;
      } else if (len === 2 && isPlainObject(k1)) {
        const objStr = stringifySimplePlainObject(k1);
        if (objStr !== undefined) return `[${p0},${objStr}]`;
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

/** Serializes a `QueryKey` using canonical plain-object ordering. */
export const hashKey = serializeKey;

/** Hashes a key with an options-like custom hash function when one is provided. */
export function hashQueryKeyByOptions<TQueryKey extends QueryKey = QueryKey>(
  queryKey: TQueryKey,
  options?: { readonly queryKeyHashFn?: ((queryKey: TQueryKey) => string) | undefined } | undefined,
): string {
  return options?.queryKeyHashFn !== undefined ? options.queryKeyHashFn(queryKey) : serializeKey(queryKey);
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
      if (!Object.hasOwn(target, key)) return false;
      if (!partialMatchValue(target[key], pattern[key])) return false;
    }
    return true;
  }

  return false;
}

/** Matches a query key or nested value partially by structural prefix. */
export const partialMatchKey = partialMatchValue;

/** Returns true when `target` begins with `prefix` under structural matching. */
export const keyStartsWith: (target: QueryKey, prefix: QueryKey) => boolean = partialMatchValue;

/** Evaluates whether a query record matches a `QueryFilter`. */
export function matchesQueryFilter(
  record: QueryFilterRecord,
  filter: QueryFilter | undefined,
  now: number,
): boolean {
  if (!filter) return true;

  const {
    queryKey,
    exact = false,
    type = "all",
    stale,
    fetchPhase,
    fetchStatus,
    predicate,
  } = filter;

  if (queryKey !== undefined) {
    if (exact) {
      const options = record.options as
        | {
            readonly queryHash?: string | undefined;
            readonly queryKeyHashFn?: ((queryKey: QueryKey) => string) | undefined;
          }
        | undefined;
      if (options?.queryKeyHashFn !== undefined) {
        if (record.queryHash !== options.queryKeyHashFn(queryKey)) return false;
      } else if (options?.queryHash !== undefined) {
        if (record.queryHash !== options.queryHash || serializeKey(record.queryKey) !== serializeKey(queryKey)) {
          return false;
        }
      } else if (record.queryHash !== serializeKey(queryKey)) {
        return false;
      }
    } else if (!keyStartsWith(record.queryKey, queryKey)) {
      return false;
    }
  }

  if (type === "active" && record.observerCount === 0) return false;
  if (type === "inactive" && record.observerCount > 0) return false;

  if (stale !== undefined) {
    const entryIsStale = isEntryStale(record.state, record.staleTime, now);
    if (entryIsStale !== stale) return false;
  }

  const phaseFilter = fetchStatus ?? fetchPhase;
  if (phaseFilter !== undefined && record.state.fetchPhase !== phaseFilter) return false;

  if (predicate && !predicate(record)) return false;

  return true;
}

/** Evaluates whether a query record matches a `QueryFilter`. */
export const matchQuery = matchesQueryFilter;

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

/** Evaluates whether a mutation record matches a `MutationFilter`. */
export const matchMutation = matchesMutationFilter;
