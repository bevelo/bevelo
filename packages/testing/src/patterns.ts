// APG keyboard sequences for the component families, as reusable prescriptions.
//
// checkPattern is the assembler; these are the standard library. Each family
// function returns the steps the WAI-ARIA Authoring Practices assign to that
// pattern, so a component test states "this is a listbox" once instead of
// re-deriving the key table in every file. The sequences only use what every
// implementation of the family must share — movement, boundaries, dismissal —
// never one library's extra keys.
//
// @stable — follows semver.

import type { PatternStep } from "./pattern";

/** How a roving group names its items, for the sequences that assert identity. */
export interface RovingSpec {
  /** Accessible names of the items in DOM order. */
  readonly items: readonly string[];
  /** Role of one item, e.g. "option", "tab", "menuitem", "radio". */
  readonly role: string;
  /** Orientation: horizontal groups reverse the arrow keys' meaning. */
  readonly orientation?: "horizontal" | "vertical";
}

function requireItems(spec: RovingSpec, family: string): void {
  if (spec.items.length < 3) {
    throw new Error(
      `${family}Pattern needs at least three items to test boundaries; got ${spec.items.length}`,
    );
  }
}

/**
 * The movement contract every APG listbox, menu, tablist, radio group and
 * toolbar shares: the forward arrow moves one item, the backward arrow moves
 * one back, and Home/End jump to the edges.
 *
 * Edge behavior has no default because the APG does not give it one: radio
 * groups wrap, listboxes clamp, tablists may do either. The test has to state
 * which contract the component claims — passing nothing would hide the
 * decision the pattern leaves open.
 */
export function rovingSteps(
  spec: RovingSpec,
  options: { readonly wraps: boolean },
): readonly PatternStep[] {
  requireItems(spec, "roving");
  const horizontal = spec.orientation === "horizontal";
  const forward = horizontal ? "ArrowRight" : "ArrowDown";
  const backward = horizontal ? "ArrowLeft" : "ArrowUp";
  const first = spec.items[0] as string;
  const second = spec.items[1] as string;
  const last = spec.items[spec.items.length - 1] as string;

  const steps: PatternStep[] = [
    { key: forward, expect: { role: spec.role, name: second } },
    { key: backward, expect: { role: spec.role, name: first } },
    { key: "End", expect: { role: spec.role, name: last } },
    { key: "Home", expect: { role: spec.role, name: first } },
  ];
  if (options.wraps === true) {
    steps.push({ key: backward, expect: { role: spec.role, name: last } });
  } else {
    // Clamped at the first item: the backward arrow changes nothing.
    steps.push({ key: backward, expect: { role: spec.role, name: first } });
  }
  return steps;
}

/**
 * The listbox pattern adds selection to movement: arrows move the active
 * option, and the active option is the selected one in a single-select listbox
 * that follows focus (the APG's recommended model).
 */
export function listboxSteps(
  spec: Omit<RovingSpec, "role">,
  options: { readonly wraps: boolean },
): readonly PatternStep[] {
  const steps: PatternStep[] = rovingSteps({ ...spec, role: "option" }, options).map((step) =>
    step.expect === undefined ? step : { ...step, expect: { ...step.expect, selected: true } },
  );
  return steps;
}

/**
 * The tablist pattern: arrows move across tabs, and a tab is selected when it
 * is activated. Manual-activation lists assert only focus here; automatic ones
 * pass `automatic: true` and get the selection assertion on movement.
 */
export function tabsSteps(
  spec: Omit<RovingSpec, "role" | "orientation">,
  options: { readonly automatic?: boolean; readonly wraps: boolean },
): readonly PatternStep[] {
  const base = rovingSteps({ ...spec, role: "tab", orientation: "horizontal" }, { wraps: options.wraps });
  if (options.automatic !== true) {
    return base;
  }
  return base.map((step) =>
    step.expect === undefined ? step : { ...step, expect: { ...step.expect, selected: true } },
  );
}
