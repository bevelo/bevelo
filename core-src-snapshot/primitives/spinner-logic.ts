// The pure logic of the `spinner` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A spinner: an indeterminate wait, announced once.
//
// A spinner says one thing — "busy" — and says it as a polite status, because a
// wait announced assertively interrupts the reader for a state that owns no
// information. As a live region it carries its accessible name, so the words that
// matter are the label, not the ring.
//
// "decorative" exists for the composition case: a loader draws a spinner beside
// its own label and must not announce the same wait twice. The rejected
// alternative is two components — a decorative ring and a status spinner — that
// differ in one attribute.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


