// A badge: a short status word or count that sits on another surface.
//
// Presentation only, and deliberately so. A badge carries no role: it reads as
// its own text, and the thing a reader needs is the word or the number. A
// "status" or "note" role would announce a container around three characters.
// A link or button badge is an interactive pill with its own activation
// contract, and it belongs with the control it would become, not here.
//
// The dot is decorative: it repeats in colour what the label already says, so it
// is hidden from the accessibility tree rather than announced as a second fact.
//
// Internal module: not a public subpath.

/** The six looks the stylesheet selects. */
export const BADGE_VARIANTS = [
  "default",
  "secondary",
  "destructive",
  "outline",
  "ghost",
  "link",
] as const;

export type BadgeVariant = (typeof BADGE_VARIANTS)[number];

