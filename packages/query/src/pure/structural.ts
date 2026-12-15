// Structural sharing for plain objects and arrays so unchanged subtrees keep referential identity.
import { isPlainObject } from "./key";

/**
 * Compares `prev` and `next` recursively for plain objects and arrays. Whenever every
 * child keeps the same value or reference, `prev` is returned so downstream equality
 * checks (`Object.is`) see zero change.
 */
export function keepEqual<T>(prev: unknown, next: T): T {
  return keepEqualInner(prev, next, 0, undefined);
}

function keepEqualInner<T>(
  prev: unknown,
  next: T,
  depth: number,
  seen: WeakSet<object> | undefined,
): T {
  if (Object.is(prev, next)) return next;
  if (typeof prev !== "object" || typeof next !== "object" || prev === null || next === null) return next;
  const isArr = Array.isArray(prev) && Array.isArray(next);
  if (!isArr && (!isPlainObject(prev) || !isPlainObject(next))) return next;
  if (depth > 32) {
    seen ??= new WeakSet();
    if (seen.has(next)) return next;
    seen.add(next);
  }
  const pKeys = isArr ? (prev as readonly unknown[]) : Object.keys(prev);
  const nKeys = isArr ? (next as unknown as readonly unknown[]) : Object.keys(next);
  const pLen = pKeys.length;
  const nLen = nKeys.length;
  type Bag = Record<string | number, unknown>;
  const pa = prev as Bag;
  const pb = next as Bag;
  let out: Bag | undefined = pLen === nLen ? undefined : ((isArr ? [] : {}) as Bag);
  for (let i = 0; i < nLen; i += 1) {
    const k = isArr ? i : (nKeys[i] as string);
    const hasPrev = isArr ? i < pLen : Object.hasOwn(pa, k);
    const merged = hasPrev ? keepEqualInner(pa[k], pb[k], depth + 1, seen) : pb[k];
    if (out === undefined) {
      if (hasPrev && Object.is(merged, pa[k])) continue;
      out = (isArr ? (prev as readonly unknown[]).slice(0, i) : {}) as Bag;
      if (!isArr) {
        for (let j = 0; j < i; j += 1) {
          const pk = nKeys[j] as string;
          out[pk] = pa[pk];
        }
      }
    }
    out[k] = merged;
  }
  return (out ?? prev) as T;
}

/** Recursively preserves equal subtrees between `prev` and `next`. */
export const replaceEqualDeep = keepEqual;
