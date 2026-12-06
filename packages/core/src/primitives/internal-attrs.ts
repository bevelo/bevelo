// Shared attribute-building helpers for primitive slot definitions.
//
// Internal module: not a public subpath.

/** Presence attribute: empty string when true, undefined when false. */
export function attrFlag(on: boolean): "" | undefined {
  return on ? "" : undefined;
}

/** Explicit ARIA boolean attribute ("true" | "false"). */
export function ariaFlag(on: boolean): "true" | "false" {
  return on ? "true" : "false";
}

/** Optional ARIA boolean attribute: "true" when true, undefined when false. */
export function ariaTrue(on: boolean): "true" | undefined {
  return on ? "true" : undefined;
}
