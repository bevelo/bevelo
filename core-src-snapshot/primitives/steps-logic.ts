// The pure logic of the `steps` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// Steps: where the user is in a sequence.
//
// Older, current and upcoming are derived from the current step's position, not
// stored beside it, so a sequence that gains an entry cannot disagree with the
// counts the user reads. The rejected alternative was per-item "state" data on the
// host's list: two sources of truth for one fact, and the one the user sees is the
// derived one anyway.
//
// A step is a button only when the host passes onSelect, because a step that can
// be skipped to and one that cannot are different promises. A disabled step is
// never a button. The list is a list with one roving tab stop's worth of
// semantics: aria-current="step" names where the user is.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


/** What a step is, relative to where the user is. */
export type StepState = "complete" | "current" | "upcoming";

export interface StepItem {
  readonly id: string;
  readonly label: string;
  /** A second line; optional. */
  readonly description?: string;
  /** A step the user may see but not skip to yet. */
  readonly disabled?: boolean;
}

/** Where the current step sits, or -1 when the current id is not in the list. */
export function stepIndexOf(items: readonly StepItem[], current: string): number {
  return items.findIndex((item) => item.id === current);
}

/** The state of the step at index, given where the user is. */
export function stepStateAt(index: number, currentIndex: number): StepState {
  if (currentIndex < 0) {
    return "upcoming";
  }
  if (index < currentIndex) {
    return "complete";
  }
  return index === currentIndex ? "current" : "upcoming";
}

