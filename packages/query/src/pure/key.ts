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

function sortObjectReplacer(_key: string, val: unknown): unknown {
  if (!isPlainObject(val)) return val;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(val).sort()) out[k] = val[k];
  return out;
}

function fastVal(value: unknown) {
  const t = typeof value;
  if (t === "string") return JSON.stringify(value);
  if (t === "number") return Number.isFinite(value) ? String(value) : "null";
  if (t === "boolean") return value ? "true" : "false";
  if (value === null || value === undefined) return "null";
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.length > 1) keys.sort();
    let body = "";
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i]!;
      const v = value[k];
      if (v === undefined) continue;
      if (v !== null && typeof v === "object") return undefined;
      const fv = fastVal(v);
      if (fv === undefined) return undefined;
      body += `${body ? "," : ""}${JSON.stringify(k)}:${fv}`;
    }
    return `{${body}}`;
  }
  return undefined;
}

/**
 * Serializes a `QueryKey` into a deterministic hash string by sorting plain
 * object keys recursively. Object property order never affects cache identity.
 */
export function serializeKey(key: QueryKey): string {
  const len = key.length;
  if (len <= 3) {
    let out = "";
    for (let i = 0; i < len; i += 1) {
      const part = fastVal(key[i]);
      if (part === undefined) return JSON.stringify(key, sortObjectReplacer);
      out += `${i ? "," : ""}${part}`;
    }
    return `[${out}]`;
  }
  return JSON.stringify(key, sortObjectReplacer);
}

/** Returns true when two `QueryKey` arrays hold identical primitive items in the same positions. */
export function samePrimitiveKey(a: QueryKey, b: QueryKey) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    if (!Object.is(x, b[i]) || (x !== null && (typeof x === "object" || typeof x === "function"))) return false;
  }
  return true;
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
) {
  if (!filter) return true;
  const queryKey = filter.queryKey;
  if (queryKey !== undefined) {
    if (filter.exact) {
      const options = record.options as
        | { readonly queryHash?: string | undefined; readonly queryKeyHashFn?: ((queryKey: QueryKey) => string) | undefined }
        | undefined;
      const hash = options?.queryKeyHashFn ? options.queryKeyHashFn(queryKey) : serializeKey(queryKey);
      if (record.queryHash !== (options?.queryHash ?? hash)) return false;
      if (!options?.queryKeyHashFn && options?.queryHash !== undefined && serializeKey(record.queryKey) !== hash) {
        return false;
      }
    } else if (!keyStartsWith(record.queryKey, queryKey)) {
      return false;
    }
  }
  const type = filter.type;
  if (type === "active" && record.observerCount === 0) return false;
  if (type === "inactive" && record.observerCount > 0) return false;
  if (filter.stale !== undefined && isEntryStale(record.state, record.staleTime, now) !== filter.stale) return false;
  const phaseFilter = filter.fetchStatus ?? filter.fetchPhase;
  return (phaseFilter === undefined || record.state.fetchPhase === phaseFilter) && (!filter.predicate || filter.predicate(record));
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
