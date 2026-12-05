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
// Internal module: not a public subpath.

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
 * `boundaryCount` pages always show at each end, and the current page always
 * has its `siblingCount` neighbours on each side. The list has the same length
 * on every page of a given count: the window around the current page slides to
 * stay clear of the ends, so nothing shifts under the pointer while paging. An
 * ellipsis stands for two pages or more; a gap of one page shows that page.
 */
export function paginationRange(
  page: number,
  pageCount: number,
  siblingCount = 1,
  boundaryCount = 1,
): readonly PaginationRangeItem[] {
  const count = normalizeCount(pageCount);
  const siblings = normalizeSiblings(siblingCount);
  const ends = Number.isFinite(boundaryCount) ? Math.max(0, Math.trunc(boundaryCount)) : 1;
  const current = clampPage(page, count);
  const pages = (from: number, to: number): PaginationPageItem[] => {
    const result: PaginationPageItem[] = [];
    for (let number = from; number <= to; number += 1) {
      result.push({ type: "page", page: number });
    }
    return result;
  };
  // Both ends, the current page with its siblings, and two gaps.
  if (count <= 2 * ends + 2 * siblings + 3) {
    return pages(1, count);
  }
  const start = Math.min(Math.max(current - siblings, ends + 2), count - ends - 1 - 2 * siblings);
  const end = start + 2 * siblings;
  return [
    ...pages(1, ends),
    start > ends + 2 ? { type: "ellipsis", side: "start" } : { type: "page", page: ends + 1 },
    ...pages(start, end),
    end < count - ends - 1 ? { type: "ellipsis", side: "end" } : { type: "page", page: count - ends },
    ...pages(count - ends + 1, count),
  ];
}
