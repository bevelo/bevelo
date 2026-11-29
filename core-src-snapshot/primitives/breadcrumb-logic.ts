// The pure logic of the `breadcrumb` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A breadcrumb: the trail from the root to where the user is.
//
// The trail is data — pages plus a maximum — because the maths of what survives
// truncation has the awkward cases, and a function from list to visible ring is
// testable without a DOM. A max below three is raised to three: fewer slots cannot
// show both the root and the current page. A NaN max disables truncation rather
// than collapsing the trail to nothing.
//
// The current page is text with aria-current="page", never a link to itself: the
// rejected alternative is the reference's link-shaped page with aria-disabled,
// which is a link that cannot be followed.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


export interface BreadcrumbItem {
  /** Reported to onNavigate; not an id in the document. */
  readonly id: string;
  readonly label: string;
  /** Where the item goes. An item without one is plain text. */
  readonly href?: string;
}

/** What the trail renders: real items, and one gap marker where items were cut. */
export type BreadcrumbEntry =
  | { readonly kind: "item"; readonly item: BreadcrumbItem; readonly index: number }
  | { readonly kind: "gap" };

/** The fewest slots a truncated trail needs: the root, the gap and where you are. */
const MIN_SLOTS = 3;

/**
 * The entries a trail renders, at most maxItems of them.
 *
 * Long trails keep the root, a gap marker, and the tail that ends on the current
 * page: the two ends are the ones a reader navigates from, and the middle is what
 * a gap is for.
 */
export function breadcrumbTrail(
  items: readonly BreadcrumbItem[],
  maxItems: number,
): readonly BreadcrumbEntry[] {
  const all: BreadcrumbEntry[] = items.map((item, index) => ({ kind: "item", item, index }));
  if (!Number.isFinite(maxItems)) {
    return all;
  }
  const max = Math.max(MIN_SLOTS, Math.trunc(maxItems));
  if (items.length <= max) {
    return all;
  }
  const tail = max - 2;
  const head = all[0];
  return [
    ...(head === undefined ? [] : [head]),
    { kind: "gap" },
    ...all.slice(items.length - tail),
  ];
}

