// The pure logic of the `item` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// An item: one row of a list, with a leading, a content and a trailing region.
//
// The row is deliberately presentational. It has no role and no ARIA state,
// because the role belongs to whatever owns the list: a row that announced itself
// as an option inside a listbox, or as a listitem inside a menu, would be
// announced twice by the component that already said it. The rejected alternative
// was to make item an option-shaped control: every list that uses it needs a
// different role, and only the list knows which.
//
// selected and disabled are therefore facts for the stylesheet, and the control
// the host puts in the trailing region owns the interaction.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


export const ITEM_VARIANTS = ["default", "outline", "muted"] as const;

export type ItemVariant = (typeof ITEM_VARIANTS)[number];

