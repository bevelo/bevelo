// The pure logic of the `pagination` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// Pagination: a labelled nav of page buttons, with ellipses, a roving tab stop
// and a controlled page.
//
// The page is the host's state. The component renders the page it is given
// (clamped, because a stale `page` from the host must not render an empty nav)
// and reports every activation through onChange; it never keeps a second
// copy that could disagree with the host's. The range is a pure function of
// { page, pageCount, siblingCount }, so all the truncation edge cases are
// testable without a DOM.
//
// Keyboard: the page numbers form one roving group (arrows move, Home/End jump),
// while Previous/Next stay ordinary tab stops at either end of the list — a
// screen reader user can reach them by Tab, and arrowing between numbers does
// not land on a button that leaves the page.
//
// @stable — follows semver.


/** A page number in the rendered range. */
export interface PaginationPageItem {
  readonly type: "page";
  readonly page: number;
}

/** A truncation marker between page numbers. */
export interface PaginationEllipsisItem {
  readonly type: "ellipsis";
  /** Which side of the current page the gap is on. */
  readonly side: "start" | "end";
}

export type PaginationRangeItem = PaginationPageItem | PaginationEllipsisItem;

function normalizeCount(pageCount: number): number {
  if (!Number.isFinite(pageCount)) {
    return 1;
  }
  // A pagination always names a page: "zero pages" is a host bug, and rendering
  // an empty nav would report nothing a user could press.
  return Math.max(1, Math.trunc(pageCount));
}

function normalizeSiblings(siblingCount: number): number {
  if (!Number.isFinite(siblingCount)) {
    return 1;
  }
  return Math.max(0, Math.trunc(siblingCount));
}

/**
 * The page number any requested page resolves to: a whole number inside 1..pageCount.
 *
 * Hosts hold `page` somewhere else and can hand over 0, -3, 2.5 or the page they
 * had before the result set shrank. Clamping here means the render and the
 * reported value agree, which is what stops a callback from carrying a page that
 * cannot be rendered.
 */
export function clampPage(page: number, pageCount: number): number {
  const count = normalizeCount(pageCount);
  if (!Number.isFinite(page)) {
    return 1;
  }
  return Math.min(count, Math.max(1, Math.trunc(page)));
}

/**
 * The page numbers and ellipses a pagination renders.
 *
 * The first and last page are always present, the current page always has its
 * `siblingCount` neighbours on each side, and a gap is shown as an ellipsis
 * rather than a jump. Radix's rule is used for the small-range case: with
 * `2 * siblingCount + 5` pages or fewer every page fits, and the extra slots
 * there are given to the side the current page is on instead of to a second
 * ellipsis.
 */
export function paginationRange(
  page: number,
  pageCount: number,
  siblingCount = 1,
): readonly PaginationRangeItem[] {
  const count = normalizeCount(pageCount);
  const siblings = normalizeSiblings(siblingCount);
  const current = clampPage(page, count);
  const pages = (from: number, to: number): PaginationPageItem[] => {
    const result: PaginationPageItem[] = [];
    for (let number = from; number <= to; number += 1) {
      result.push({ type: "page", page: number });
    }
    return result;
  };
  const ellipsis = (side: "start" | "end"): PaginationEllipsisItem => ({
    type: "ellipsis",
    side,
  });

  if (count <= 2 * siblings + 5) {
    return pages(1, count);
  }

  const leftSibling = Math.max(current - siblings, 1);
  const rightSibling = Math.min(current + siblings, count);
  const showLeft = leftSibling > 2;
  const showRight = rightSibling < count - 1;

  if (!showLeft && !showRight) {
    // Not reachable for a range this large, but the fallback keeps the function
    // total instead of returning a nav with no current page in it.
    return pages(1, count);
  }

  if (!showLeft) {
    // Room at the start: spend the free slots on more leading pages.
    const end = 3 + 2 * siblings;
    return [...pages(1, end), ellipsis("end"), ...pages(count, count)];
  }

  if (!showRight) {
    const start = count - (3 + 2 * siblings) + 1;
    return [...pages(1, 1), ellipsis("start"), ...pages(start, count)];
  }

  return [
    ...pages(1, 1),
    ellipsis("start"),
    ...pages(leftSibling, rightSibling),
    ellipsis("end"),
    ...pages(count, count),
  ];
}

/**
 * The two names every step button carries: `data-part` is this kit's name for
 * the element, `data-slot` is the reference stylesheet's.
 *
 * They live in tables rather than in a ternary inside the view because the
 * selector audit reads the component sources as text: a name computed from a
 * variable reads as a part nobody emits. Two literals, one per step, are the
 * whole reason this table exists.
 */
const STEP_PARTS = {
  previous: { "data-part": "previous", "data-slot": "pagination-previous" },
  next: { "data-part": "next", "data-slot": "pagination-next" },
  first: { "data-part": "first", "data-slot": "pagination-first" },
  last: { "data-part": "last", "data-slot": "pagination-last" },
} as const;

