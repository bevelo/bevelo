// The selection maths and key steps of a standalone listbox, on option values
// in list order. Pure, so a test needs no DOM.
//
// A Shift range runs from the anchor, the option chosen last without Shift, to
// the option pressed, and adds to the anchor's base, the selection when the
// anchor was set. Extending a range again replaces the range and keeps the
// base, as a file manager does.
//
// Internal module: not a public subpath.

import { shallowEqualArray } from "@bevelo/runtime/equal";

/** Where Shift ranges start, and the selection they add to. */
export interface RangeAnchor {
  readonly value: string;
  readonly base: readonly string[];
}

/** A row the keys step over: its value, and whether it can be reached. */
export interface StepRow {
  readonly value: string;
  readonly disabled: boolean;
}

/** A key's move through the list: a count of enabled rows, or one end. */
export type ListboxStep = number | "first" | "last";

/** How far PageUp and PageDown move. */
const PAGE = 10;

/** The values from `from` to `to` in list order, both included, either way round. */
function valuesBetween(order: readonly string[], from: string, to: string): string[] {
  const start = order.indexOf(from);
  const end = order.indexOf(to);
  if (start === -1 || end === -1) {
    return [];
  }
  return order.slice(Math.min(start, end), Math.max(start, end) + 1);
}

/**
 * The selection a Shift range makes: the anchor's base when `additive`, plus
 * every selectable value between the anchor and `to`.
 */
export function rangeSelection(
  order: readonly string[],
  anchor: RangeAnchor,
  to: string,
  additive: boolean,
  selectable: (value: string) => boolean,
): string[] {
  const range = valuesBetween(order, anchor.value, to).filter(selectable);
  const base = additive ? anchor.base : [];
  const kept = new Set(base);
  return [...base, ...range.filter((value) => !kept.has(value))];
}

/** The selection with `value` added, or removed when it is there. */
export function toggledValues(selected: readonly string[], value: string): string[] {
  return selected.includes(value)
    ? selected.filter((entry) => entry !== value)
    : [...selected, value];
}

/** Every selectable value, or none of them once all are, as Ctrl+A twice. */
export function allToggled(selected: readonly string[], selectable: readonly string[]): string[] {
  const current = new Set(selected);
  if (selectable.length > 0 && selectable.every((value) => current.has(value))) {
    const removed = new Set(selectable);
    return selected.filter((value) => !removed.has(value));
  }
  return [...selected, ...selectable.filter((value) => !current.has(value))];
}

/** Whether two value lists hold the same values in the same order. */
export function sameValues(a: readonly string[], b: readonly string[]): boolean {
  return shallowEqualArray(a, b);
}

/**
 * The step a key takes along the list's axis: arrows on it, Home and End,
 * PageUp and PageDown. Undefined for any other key, the cross axis included.
 */
export function listboxStep(
  key: string,
  orientation: "horizontal" | "vertical",
): ListboxStep | undefined {
  const horizontal = orientation === "horizontal";
  switch (key) {
    case "ArrowDown":
      return horizontal ? undefined : 1;
    case "ArrowUp":
      return horizontal ? undefined : -1;
    case "ArrowRight":
      return horizontal ? 1 : undefined;
    case "ArrowLeft":
      return horizontal ? -1 : undefined;
    case "Home":
      return "first";
    case "End":
      return "last";
    case "PageDown":
      return PAGE;
    case "PageUp":
      return -PAGE;
    default:
      return undefined;
  }
}

/**
 * The enabled row a step lands on. It counts from `from`'s position in the list,
 * so a step from a disabled row reaches the enabled rows around it. A step past
 * an end wraps with `loop`, and otherwise stops on the last row it can reach.
 * Undefined when no row is enabled.
 */
export function stepFrom(
  rows: readonly StepRow[],
  from: string | undefined,
  step: ListboxStep,
  loop: boolean,
): string | undefined {
  const enabled = rows.filter((row) => !row.disabled);
  if (enabled.length === 0) {
    return undefined;
  }
  if (step === "first") {
    return enabled[0]?.value;
  }
  if (step === "last") {
    return enabled[enabled.length - 1]?.value;
  }
  const at = from === undefined ? -1 : rows.findIndex((row) => row.value === from);
  if (at === -1) {
    return (step > 0 ? enabled[0] : enabled[enabled.length - 1])?.value;
  }
  const forward = step > 0;
  // The enabled rows before and after `from`, so a disabled `from` sits between them.
  const before = rows.slice(0, at).filter((row) => !row.disabled);
  const after = rows.slice(at + 1).filter((row) => !row.disabled);
  const here = rows[at]?.disabled === true ? [] : [rows[at] as StepRow];
  const ordered = [...before, ...here, ...after];
  const origin = before.length - (here.length === 0 ? (forward ? 1 : 0) : 0);
  const count = Math.abs(step);
  const target = origin + (forward ? count : -count);
  if (target >= 0 && target < ordered.length) {
    return ordered[target]?.value;
  }
  if (!loop || Math.abs(step) !== 1) {
    return (target < 0 ? ordered[0] : ordered[ordered.length - 1])?.value;
  }
  return (target < 0 ? ordered[ordered.length - 1] : ordered[0])?.value;
}
