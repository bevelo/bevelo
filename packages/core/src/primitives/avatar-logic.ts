// The pure logic of the `avatar` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.


// An avatar: an image plus an initials fallback, driven by the image's own
// load and error events.
//
// The only state the component owns is the image lifecycle. Everything else —
// name, size, which source to show — arrives as a prop, and the fallback is
// derived from it: initials are shown exactly when there is no picture to
// paint, so a host never has to keep a second flag in sync with the load state.
//
// The image lifecycle is a small machine in spirit, but a machine would add a
// state layer whose only transitions are "the browser told us something", so it
// stays a signal: loading -> loaded, loading -> error, and error is terminal.


// The initials rule lives in the foundation (../foundation/text), where a host
// can use it without an avatar; the name this component already published stays
// importable from here.
export { initials } from "../foundation/text";

/** What the image is doing right now. */
export type AvatarStatus = "loading" | "loaded" | "error";

/** The three sizes the stylesheet has rules for. */
export type AvatarSize = "sm" | "md" | "lg";

