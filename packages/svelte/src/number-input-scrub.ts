// The context a `NumberInput` gives the scrub areas inside it.
//
// Internal: not exported from any public subpath.

import type { PrimitivePart } from "@bevelo/core";

/** The number input a scrub area inside it renders its part from. */
export interface ScrubTarget {
  part(name: string): PrimitivePart | undefined;
}

export const SCRUB_TARGET = Symbol("number-input-scrub");
