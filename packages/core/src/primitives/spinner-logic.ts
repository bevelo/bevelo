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
// Internal module: not a public subpath.
