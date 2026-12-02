// A radio group: one selection out of a list, with a roving tabindex.
//
// The group owns two things, both of them focus/selection bookkeeping: which
// value is chosen (when the host does not control it) and which radio currently
// carries the tabindex. Everything else is read from props.
//
// Movement follows the APG radio pattern: arrows move *and* select, Home/End
// move focus only, and Space selects the focused radio. Horizontal arrows follow
// the element's reading direction (`:dir(rtl)`), so "next" means right in LTR and
// left in RTL; vertical groups never flip.
//
// Markup: every item is a `label[data-slot="label"]` row holding the dot
// (`[role=radio][data-slot="radio"]`, with the mark inside) and the visible
// text beside it. The stylesheet sizes
// `[data-slot="radio"]` to the 16px circle, so the words cannot live in that
// element. The row keeps the click handler (a label's activation only reaches a
// labelable descendant, and a span is not one) and mirrors the state for CSS.
//
// Internal module: not a public subpath.

import type { Child } from "../description";

/** One radio in the group. */
export interface RadioItem {
  readonly value: string;
  /** Visible text, and the radio's accessible name. */
  readonly label: string;
  readonly disabled?: boolean;
  /** Content rendered before the label, with a `data-icon` wrapper that is
   * aria-hidden: the label stays the accessible name. */
  readonly icon?: readonly Child[];
  /** Secondary text rendered after the label, in a `span[data-description]`.
   * Presentational: the accessible name stays `label`, so a description never
   * changes what the radio is called. */
  readonly description?: string;
}

export type RadioOrientation = "horizontal" | "vertical";

