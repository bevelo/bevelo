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
// readDirection is the same judgement made callable: the element is a parameter,
// no document is read, so a host (or a test) can ask about a detached tree.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


export type Direction = "ltr" | "rtl";

export const DIRECTIONS = ["ltr", "rtl"] as const;

/**
 * The writing direction an element is in: its own dir, the nearest ancestor's,
 * or ltr when the tree says nothing.
 *
 * "auto" answers ltr. A dir=auto subtree resolves per paragraph from its
 * content, and a component that guessed rtl for it would flip the arrow keys of
 * an English paragraph to suit a Hebrew one. Unknown is not a third direction:
 * the caller asked which way the writing goes, and the honest answer for a
 * document that never said is left-to-right.
 */
export function readDirection(element: Element | null): Direction {
  const nearest = element?.closest("[dir]");
  const declared = nearest?.getAttribute("dir")?.toLowerCase();
  return declared === "rtl" ? "rtl" : "ltr";
}

