// An accordion: a list of disclosures sharing one open set and one roving tab stop.
//
// The open set is a *value*, not an interaction mode: `value` (controlled) or
// `defaultValue` (uncontrolled) decides what is open and every gesture reports
// the next set through `onChange`. A machine per item was the alternative
// and it was rejected twice over: a machine's state is one value while an
// accordion holds a set, and an item's events mean the same thing whether it is
// open or closed, so there is no state-dependent event graph to write down. An
// open/closed machine fits one disclosure; collapsible.ts is that component.
//
// Focus is the one thing this component owns on its own. It is a value too
// (`focus`) rather than a machine state: it moves on keys without opening
// anything, and the flush that rewrites tabindex comes a microtask after the key,
// so the handler focuses the element it already has instead of the one the next
// render would find.
//
// Each trigger sits inside an `<hN>` (`headingLevel`, default 3) so the sections
// appear in landmark navigation. The heading is a wrapper only: the button still
// owns the open state and is what the panel's `aria-labelledby` points at.
//
// Internal module: not a public subpath.

import type { Child } from "../description";

/** One disclosure in the accordion. */
export interface AccordionItem {
  /** Identity of the item; it is the value the open set carries. */
  readonly value: string;
  /** The trigger's text. */
  readonly label: string;
  /** A disabled item cannot be opened, closed or reached with the arrows. */
  readonly disabled?: boolean;
  /** The panel's content. */
  readonly content?: readonly Child[];
}

/** `single` keeps one item open at a time; `multiple` keeps a set. */
export type AccordionType = "single" | "multiple";

/**
 * Drops duplicate values and, for `single`, everything after the first.
 *
 * Hosts drive the open set through a list for both types; the normalisation is
 * what makes "single" a fact instead of a convention a host could break.
 */
export function normalizeOpen(
  values: readonly string[],
  type: AccordionType,
): readonly string[] {
  const unique = [...new Set(values)];
  return type === "single" ? unique.slice(0, 1) : unique;
}
