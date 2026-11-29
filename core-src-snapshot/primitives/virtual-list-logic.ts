// The pure logic of the `virtual-list` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type { Virtualizer, VirtualizerAlign } from "@ui-kit/virtual";
import type { ListWindow } from "../foundation/lists";

// A virtual list: the root is the scroller, and only the rows in view exist in
// the DOM. The window itself is not this component's maths: foundation/lists'
// listWindow turns a count, a scroll position, a viewport and a row height into
// the slice to render, and @ui-kit/virtual's createVirtualizer supplies the
// event-driven half a pure function cannot — scroll and resize, coalesced. This
// component reads the numbers (from props, or from the element's box, or from the
// binding's measurement) and renders the slice; it computes no window of its own.
//
// Rows are placeholders. Every visible index renders an empty
// <div data-index role="listitem"> with a fixed inline height; a host (or the
// adapter above it) fills that element with the row's content. The rows are
// direct children of the role="list" root, and the spacer that reserves the
// data set's height comes after them: list semantics only work when the
// listitems are the list's own children, and aria-rowcount is not a list
// attribute at all. A windowed list has no stable item count in the DOM, so
// every row carries aria-setsize (the data count) and aria-posinset (its
// 1-based position in that set) — that is what lets a screen reader announce
// "row 4 of 5000" while four rows exist. Rejected: the spacer as the items'
// wrapper (the first version's markup), which puts a non-list element between
// the list and its items, and aria-rowcount, which is a table/grid attribute
// no screen reader reads on a list. Rejected alternative: a render prop
// returning row content, which would make the description tree depend on host
// data and turn every patch into a comparison of markup this component cannot
// key. A row that stays visible keeps its DOM node,
// and therefore the content a host put in it, across a scroll; a row that leaves
// the window is destroyed and has to be filled again when it comes back.
//
// The fixed height is what keeps the window honest: a row that grew with its
// content would move every row below it and invalidate the range it was rendered
// for.
//
// @stable — follows semver.


/** Where {@link virtualList}'s scrollToIndex puts an item in the viewport. */
export type VirtualListAlign = VirtualizerAlign;

/** The rendered window: [start, end), the same half-open interval
 * foundation/lists' listWindow returns. */
export interface VirtualListVisibleRange {
  readonly start: number;
  /** Exclusive: end - start rows are rendered. */
  readonly end: number;
}

/**
 * A range the binding reported, tagged with the props it was measured under.
 *
 * The tag is the whole point: a range computed for 100 items must not describe a
 * list that now holds 5, and the virtualizer only hears about data changes
 * through the next scroll or resize it sees. Comparing the tag is what lets a
 * prop change re-window immediately, without an effect that would render the
 * window twice.
 */
interface MeasuredWindow {
  readonly range: ListWindow;
  readonly count: number;
  readonly itemSize: number;
  readonly overscan: number;
  readonly height: number;
}

/**
 * A windowed list.
 *
 * The host owns the data; this component owns which slice of it exists. Rows are
 * empty, fixed-height placeholders keyed by data-index for the host to fill,
 * which is what keeps a windowed list cheap while the content stays the host's
 * business.
 */
