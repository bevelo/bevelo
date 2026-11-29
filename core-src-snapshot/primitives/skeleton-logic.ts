// The pure logic of the `skeleton` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A skeleton: the shape of content that has not arrived.
//
// It is always hidden from the accessibility tree. A screen reader gains nothing
// from ten placeholder boxes, and the one announcement worth making — "loading" —
// belongs to the loader or the spinner, which say it once. The rejected
// alternative is a per-skeleton role=status: ten regions each announcing
// themselves is how a page becomes unusable with a screen reader.
//
// Sizes are accepted as CSS length strings, which are validated rather than
// trusted: a host passing "60%" is normal, a host passing a semicolon plus a
// declaration would otherwise write it into the style attribute. An invalid
// length is dropped, not corrected, because a guessed width is a layout nobody
// asked for.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


/** A length a stylesheet may carry: digits, an optional fraction, and one of the
 * units this kit documents. A bare number is pixels in the style grammar. */
const SAFE_LENGTH = /^[0-9]+(?:\.[0-9]+)?(?:px|rem|em|%|ch|vw|vh)?$/;

/** The declared length, or undefined when it is not one a stylesheet may carry. */
export function safeLength(value: string): string | undefined {
  const trimmed = value.trim();
  return SAFE_LENGTH.test(trimmed) ? trimmed : undefined;
}

/** How many lines a text skeleton renders: one at least, whole numbers only. */
export function skeletonLines(lines: number): number {
  if (!Number.isFinite(lines)) {
    return 1;
  }
  return Math.max(1, Math.trunc(lines));
}

