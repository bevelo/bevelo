// Structural sharing for plain objects and arrays so unchanged subtrees keep referential identity.
import { isPlainObject } from "./key";

/**
 * Compares `prev` and `next` recursively for plain objects and arrays. Whenever every
 * child keeps the same value or reference, `prev` is returned so downstream equality
 * checks (`Object.is`) see zero change.
 */
export function keepEqual<T>(prev: unknown, next: T): T {
  if (Object.is(prev, next)) return next;

  const prevArray = Array.isArray(prev);
  const nextArray = Array.isArray(next);

  if (prevArray && nextArray) {
    const pArr = prev as readonly unknown[];
    const nArr = next as readonly unknown[];
    const len = nArr.length;
    let copy: unknown[] | undefined = pArr.length === len ? undefined : new Array(len);
    for (let i = 0; i < len; i += 1) {
      const prevItem = i < pArr.length ? pArr[i] : undefined;
      const child = keepEqual(prevItem, nArr[i]);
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
    const nKeys = Object.keys(nObj);
    let result: Record<string, unknown> | undefined = Object.keys(pObj).length === nKeys.length ? undefined : {};

    for (let i = 0; i < nKeys.length; i += 1) {
      const k = nKeys[i]!;
      const hasPrev = Object.hasOwn(pObj, k);
      const merged = hasPrev ? keepEqual(pObj[k], nObj[k]) : nObj[k];
      if (result !== undefined) {
        result[k] = merged;
      } else if (!hasPrev || !Object.is(merged, pObj[k])) {
        result = {};
        for (let j = 0; j < i; j += 1) {
          const prevK = nKeys[j]!;
          result[prevK] = pObj[prevK];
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
