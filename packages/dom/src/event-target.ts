// DOM target relationships adapters expose to primitives as probes.
//
// @stable — follows semver.

/** Whether one input's target is or sits inside an element matching selector. */
export function inputTargetWithin(input: unknown, selector: string): boolean {
  const target = (input as { target?: unknown } | null)?.target as {
    closest?: (query: string) => unknown;
  } | null | undefined;
  return typeof target?.closest === "function" && target.closest(selector) !== null;
}

const TABLE_CONTROL_SELECTOR =
  "button, a[href], input, select, textarea, [role='button'], [role='checkbox'], [role='link']";

/** Whether a table press belongs to the row rather than a control inside it. */
export function tablePressBelongsToRow(input: unknown): boolean {
  return !inputTargetWithin(input, TABLE_CONTROL_SELECTOR);
}

/** Whether a tree-grid press belongs to the row rather than its twisty. */
export function treeGridPressBelongsToRow(input: unknown): boolean {
  return !inputTargetWithin(input, "[data-toggle]");
}

/** Whether a pointer/focus movement remains inside the target's nearest region. */
export function inputMovementStaysWithin(input: unknown, selector: string): boolean {
  const target = (input as { target?: unknown } | null)?.target;
  if (!(target instanceof Element)) return false;
  const region = target.closest(selector);
  if (region === null) return false;
  const next = (input as { relatedTarget?: unknown } | null)?.relatedTarget;
  return next instanceof Node && region.contains(next);
}
