// The pure half of an overlay's presence contract: the phase names and the
// attribute names a host writes while entering or exiting. The DOM work that
// observes and applies those phases lives in ./platform.
//
// Internal module: not a public subpath.

export type LayerPhase = "idle" | "entering" | "exiting";

export const STARTING_STYLE_ATTRIBUTE = "data-starting-style";

export const ENDING_STYLE_ATTRIBUTE = "data-ending-style";
