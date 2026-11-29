// The pure logic of the `image` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// An image: a responsive picture with a frame, a load state and a fallback.
//
// The lifecycle is a signal rather than a machine, for the same reason avatar's is:
// loading, loaded and error are things the browser said, not decisions this
// component makes. Error is terminal — a late load from the previous source must
// not bring the picture back — and a status the host declares is a correction that
// wins. The text alternative follows the state: a picture that failed still needs
// its alternative, so the root becomes role=img named by the alt and the fallback
// (or the alt text) is painted where the picture would be. The rejected
// alternative was an empty frame: a named image containing nothing.
//
// The frame's shape is only written when both numbers are usable; a width without
// a height is an intrinsic size, not an aspect.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


export type ImageStatus = "loading" | "loaded" | "error";

