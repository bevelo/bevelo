// The pure logic of the `direction` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A writing-direction provider.
//
// There is no context object here, and that is the decision: the DOM already has
// one. A component that flips — radio's arrow keys, attached-tabs, the roving
// engine — asks with :dir() or reaches for the nearest [dir] ancestor, so the
// provider's whole job is to put the attribute where inheritance can do the
// work. The rejected alternative was a context store in the kit: a second answer
// to a question the DOM answers, and one that would have to be threaded through
// every portalled panel, which leaves its ancestor's subtree and would therefore
// keep the old direction.
//
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


export type Direction = "ltr" | "rtl";

export const DIRECTIONS = ["ltr", "rtl"] as const;


