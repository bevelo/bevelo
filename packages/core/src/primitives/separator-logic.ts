// A separator: a layout line whose only decisions are its orientation, whether
// it carries meaning, and its accessible name.
//
// Decorative and semantic separators are different things, not a flag on one
// thing: a decorative line is removed from the accessibility tree entirely
// (role=none and no ARIA), while a semantic one is exposed as a separator and
// needs a name when it is not obvious from context.
//
// Internal module: not a public subpath.

export type SeparatorOrientation = "horizontal" | "vertical";

