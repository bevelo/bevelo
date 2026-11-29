// The pure logic of the `badge` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A badge: a short status word or count that sits on another surface.
//
// Presentation only, and deliberately so. A badge carries no role: it reads as
// its own text, and the thing a reader needs is the word or the number. A
// "status" or "note" role would announce a container around three characters.
// The rejected alternative was the reference's badge as a link or button
// surface, which is an interactive pill with its own activation contract and
// belongs with the control it would become, not here.
//
// The dot is decorative: it repeats in colour what the label already says, so it
// is hidden from the accessibility tree rather than announced as a second fact.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


/** The six looks the ported stylesheet selects. */
export const BADGE_VARIANTS = [
  "default",
  "secondary",
  "destructive",
  "outline",
  "ghost",
  "link",
] as const;

export type BadgeVariant = (typeof BADGE_VARIANTS)[number];

