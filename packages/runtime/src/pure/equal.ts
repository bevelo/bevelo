// Pure value-equality helpers over plain records, arrays, and nested plain data.
//
// Zero DOM globals, zero runtime allocations in the common shallow paths, and no
// Object.keys array allocation.
//
// @experimental

/** Shallow equality over two plain records, comparing own enumerable keys with `Object.is`. */
export function shallowEqualRecord(
  a: object | null | undefined,
  b: object | null | undefined,
): boolean {
  if (Object.is(a, b)) return true;
  if (a == null || b == null) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  let leftCount = 0;
  for (const key in left) {
    if (Object.hasOwn(left, key)) leftCount += 1;
  }
  let rightCount = 0;
  for (const key in right) {
    if (!Object.hasOwn(right, key)) continue;
    rightCount += 1;
    if (!Object.hasOwn(left, key) || !Object.is(left[key], right[key])) return false;
  }
  return leftCount === rightCount;
}

/** Shallow element-wise equality over two readonly arrays using `Object.is`. */
export function shallowEqualArray<T>(
  a: readonly T[] | null | undefined,
  b: readonly T[] | null | undefined,
): boolean {
  if (a === b) return true;
  if (a == null || b == null || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (!Object.is(a[i], b[i])) return false;
  }
  return true;
}

/** Recursive equality over plain objects, arrays, and primitives using `Object.is`. */
export function deepEqualPlain(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const aArr = Array.isArray(a);
  const bArr = Array.isArray(b);
  if (aArr || bArr) {
    if (!aArr || !bArr || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqualPlain(a[i], b[i])) return false;
    }
    return true;
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  let leftCount = 0;
  for (const key in left) {
    if (Object.hasOwn(left, key)) leftCount += 1;
  }
  let rightCount = 0;
  for (const key in right) {
    if (!Object.hasOwn(right, key)) continue;
    rightCount += 1;
    if (!Object.hasOwn(left, key) || !deepEqualPlain(left[key], right[key])) return false;
  }
  return leftCount === rightCount;
}
