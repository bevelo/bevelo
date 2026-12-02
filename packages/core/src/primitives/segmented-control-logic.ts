// The pure logic of the `segmented-control` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

// A segmented control: one choice out of a short row, with a roving tab stop.
//
// It IS a single-choice control, unlike toggle-group: exactly one segment is
// checked, the checked segment carries the tab stop, and moving with the arrows
// changes the choice, not only the focus. That is the radio-group contract, so
// the items are buttons with role=radio and aria-checked rather than pressed
// toggles — a screen reader then announces "checked, 2 of 4" instead of leaving
// the user to infer the exclusivity.
//
// `value` is controlled when present, and the component falls back to its own
// signal when only `defaultValue` is given. Both paths report through
// onChange; the controlled path never writes back, so the host's copy stays
// the single source of truth.


/** One segment. */
export interface SegmentedItem {
  /** Reported through onChange; also the stable key. */
  readonly value: string;
  /** Visible text of the segment. */
  readonly label: string;
  readonly disabled?: boolean;
}

