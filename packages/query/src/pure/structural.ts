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
  if (depth > 32 && next !== null && typeof next === "object") {
    seen ??= new WeakSet();
    if (seen.has(next)) return next;
    seen.add(next);
  }

  const prevArray = Array.isArray(prev);
  const nextArray = Array.isArray(next);

  if (prevArray && nextArray) {
    const pArr = prev as readonly unknown[];
    const nArr = next as readonly unknown[];
    const len = nArr.length;
    let copy: unknown[] | undefined = pArr.length === len ? undefined : new Array(len);
    for (let i = 0; i < len; i += 1) {
      const prevItem = i < pArr.length ? pArr[i] : undefined;
      const child = keepEqualInner(prevItem, nArr[i], depth + 1, seen);
      if (copy !== undefined) {
        copy[i] = child;
      } else if (!Object.is(child, pArr[i])) {
        copy = new Array(len);
        for (let j = 0; j < i; j += 1) {
          copy[j] = pArr[j];
        }
        copy[i] = child;
      }
    }
    return (copy ?? pArr) as unknown as T;
  }

  if (!prevArray && !nextArray && isPlainObject(prev) && isPlainObject(next)) {
    const pObj = prev as Record<string, unknown>;
    const nObj = next as Record<string, unknown>;
    let pCount = 0;
    for (const k in pObj) {
      if (Object.hasOwn(pObj, k)) pCount += 1;
    }
    let nCount = 0;
    for (const k in nObj) {
      if (Object.hasOwn(nObj, k)) nCount += 1;
    }
    let result: Record<string, unknown> | undefined = pCount === nCount ? undefined : {};

    for (const k in nObj) {
      if (!Object.hasOwn(nObj, k)) continue;
      const hasPrev = Object.hasOwn(pObj, k);
      const merged = hasPrev ? keepEqualInner(pObj[k], nObj[k], depth + 1, seen) : nObj[k];
      if (result !== undefined) {
        result[k] = merged;
      } else if (!hasPrev || !Object.is(merged, pObj[k])) {
        result = {};
        for (const prevK in nObj) {
          if (prevK === k) break;
          if (Object.hasOwn(nObj, prevK)) result[prevK] = pObj[prevK];
        }
        result[k] = merged;
      }
    }

    return (result ?? prev) as T;
  }

  return next;
}

/** Recursively preserves equal subtrees between `prev` and `next`. */
export const replaceEqualDeep = keepEqual;
