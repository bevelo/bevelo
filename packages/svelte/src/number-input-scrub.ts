// The context a `NumberInput` gives the scrub areas inside it.
//
// Internal: not exported from any public subpath.

/** What a scrub area inside a number input steps through. */
export interface ScrubTarget {
  step(steps: number): void;
  blocked(): boolean;
}

export const SCRUB_TARGET = Symbol("number-input-scrub");
