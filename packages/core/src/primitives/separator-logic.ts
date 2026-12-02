// The pure logic of the `separator` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

// A separator: a layout line whose only decisions are its orientation, whether
// it carries meaning, and its accessible name.
//
// Decorative and semantic separators are different things, not a flag on one
// thing: a decorative line is removed from the accessibility tree entirely
// (role=none and no ARIA), while a semantic one is exposed as a separator and
// needs a name when it is not obvious from context.


export type SeparatorOrientation = "horizontal" | "vertical";

