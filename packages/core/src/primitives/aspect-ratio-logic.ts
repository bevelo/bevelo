// The pure logic of the `aspect-ratio` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// An aspect ratio box: a frame that keeps its shape while its width changes.
//
// The ratio is a number, not a width and a height, because that is the form CSS
// takes ("aspect-ratio: 1.7777") and two integers invite the question of which
// one the host got wrong. A ratio that cannot hold a box — zero, a negative,
// NaN, infinity — is dropped instead of clamped: a 0-height frame is what a
// mistaken caller asked for, and silently painting a square would hide the bug.
//
// The rejected alternative is the padding-top percentage, the pre-2021
// technique: it makes the frame's height depend on its width's box in a way that
// breaks as soon as the frame is a grid or flex item, and it needs a positioned
// child to hold the content.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


/** Whether a ratio describes a box: finite and strictly positive. */
export function usableRatio(ratio: number): boolean {
  return Number.isFinite(ratio) && ratio > 0;
}

