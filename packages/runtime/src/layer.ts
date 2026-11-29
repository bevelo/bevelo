// The pure half of an overlay's presence and dismissal contract: phase names,
// attribute names and dismissal causes. DOM observation and enforcement live in
// @ui-kit/dom; this module carries only the shared vocabulary both sides need.
//
// @stable — follows semver.

export type LayerPhase = "idle" | "entering" | "exiting";

export type DismissReason = "escape-key" | "outside-press";

export const STARTING_STYLE_ATTRIBUTE = "data-starting-style";

export const ENDING_STYLE_ATTRIBUTE = "data-ending-style";
