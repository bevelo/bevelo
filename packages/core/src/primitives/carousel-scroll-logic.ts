// Where a scrolling carousel's pages rest, from its slides' measured layout.
// Pure, so it runs without a DOM. Positions are scroll positions along the
// carousel's axis from its start edge; right to left counts from the right.
//
// @internal — the scrolling carousel's geometry; not a public subpath.

/** Where a page lines up in the viewport. */
export type CarouselAlign = "start" | "center" | "end";

/** How many slides one page holds, or `"auto"` for as many as fit. */
export type CarouselSlidesPerPage = number | "auto";

/** A slide's place along the axis, from the start of the scrollable area. */
export type CarouselSlideBox = { readonly start: number; readonly size: number };

/** One page: the slides that scroll in together, and where it rests. */
export type CarouselPage = {
  /** Indexes of the slides it holds, in order. */
  readonly slides: number[];
  /** The scroll position it rests at. */
  readonly position: number;
  /** The slide the browser snaps to for this page. */
  readonly leader: number;
  /** The leader's scroll margin at the start edge, which lines the page up by `align`. */
  readonly margin: number;
};

/** What the pages are laid out against. */
export type CarouselView = {
  /** The viewport's size along the axis, less its scroll padding. */
  readonly snapport: number;
  readonly paddingStart: number;
  /** The largest scroll position. */
  readonly maxScroll: number;
  readonly align: CarouselAlign;
  readonly slidesPerPage: CarouselSlidesPerPage;
};

/**
 * A looping carousel's slides wherever its rotation puts them: their sizes in
 * their own order, the gap between neighbours, and where the slide shown
 * first starts. The last slide's neighbour is the first.
 */
export type CarouselTrack = { readonly sizes: readonly number[]; readonly gap: number; readonly start: number };

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

/** Groups slides into pages: `count` at a time, or with `"auto"`, as many as fit in the snapport. */
export function groupSlides(
  slides: readonly CarouselSlideBox[],
  snapport: number,
  count: CarouselSlidesPerPage,
): number[][] {
  const groups: number[][] = [];
  if (count !== "auto") {
    const size = Math.max(1, Math.floor(count));
    for (let index = 0; index < slides.length; index += size) {
      const group: number[] = [];
      for (let at = index; at < Math.min(slides.length, index + size); at += 1) group.push(at);
      groups.push(group);
    }
    return groups;
  }
  slides.forEach((slide, index) => {
    const group = groups[groups.length - 1];
    const first = group === undefined ? undefined : slides[group[0] ?? 0];
    // Half a pixel of slack: measured sizes carry fractions.
    if (group !== undefined && first !== undefined && slide.start + slide.size - first.start <= snapport + 0.5) {
      group.push(index);
    } else {
      groups.push([index]);
    }
  });
  return groups;
}

/** How far before the snapport's start a page of `size` begins, so it lines up by `align`. */
function alignOffset(align: CarouselAlign, snapport: number, size: number): number {
  if (align === "start") return 0;
  return align === "center" ? (snapport - size) / 2 : snapport - size;
}

function pageOf(boxes: readonly CarouselSlideBox[], group: number[], view: CarouselView): CarouselPage {
  const first = boxes[group[0] ?? 0] ?? { start: 0, size: 0 };
  const last = boxes[group[group.length - 1] ?? 0] ?? first;
  const margin = alignOffset(view.align, view.snapport, last.start + last.size - first.start);
  return { slides: [...group], position: first.start - margin - view.paddingStart, leader: group[0] ?? 0, margin };
}

/**
 * The pages of a carousel that doesn't loop. Each rests where the browser
 * would snap its leader, clamped to the scroll range, and pages that would
 * rest at the same place merge, so five slides three to a view make three pages.
 */
export function carouselPages(slides: readonly CarouselSlideBox[], view: CarouselView): CarouselPage[] {
  const pages: CarouselPage[] = [];
  for (const group of groupSlides(slides, view.snapport, view.slidesPerPage)) {
    const page = pageOf(slides, group, view);
    const position = clamp(page.position, 0, view.maxScroll);
    const previous = pages[pages.length - 1];
    if (previous !== undefined && Math.abs(position - previous.position) < 1) {
      previous.slides.push(...group);
      continue;
    }
    pages.push({ ...page, position });
  }
  return pages;
}

/** Where each slide sits when the track shows slide `first` first. */
export function placeSlides(track: CarouselTrack, first: number): CarouselSlideBox[] {
  const count = track.sizes.length;
  const boxes: CarouselSlideBox[] = new Array<CarouselSlideBox>(count);
  let at = track.start;
  for (let step = 0; step < count; step += 1) {
    const index = (first + step) % count;
    const size = track.sizes[index] ?? 0;
    boxes[index] = { start: at, size };
    at += size + track.gap;
  }
  return boxes;
}

/**
 * Reads a looping track from slides measured with slide `first` shown first,
 * or null unless they sit in that rotation with even gaps (content that doesn't
 * lay out by CSS `order` doesn't).
 */
export function measureTrack(slides: readonly CarouselSlideBox[], first: number): CarouselTrack | null {
  const lead = slides[first];
  const next = slides[(first + 1) % slides.length];
  if (slides.length < 2 || lead === undefined || next === undefined) return null;
  const track: CarouselTrack = {
    sizes: slides.map((slide) => slide.size),
    gap: next.start - lead.start - lead.size,
    start: lead.start,
  };
  const placed = placeSlides(track, first);
  return placed.every((box, index) => Math.abs(box.start - (slides[index]?.start ?? Number.NaN)) < 1) ? track : null;
}

const loopGroups = (track: CarouselTrack, view: CarouselView): number[][] =>
  groupSlides(placeSlides(track, 0), view.snapport, view.slidesPerPage);

/**
 * A looping carousel's pages with slide `first` shown first. Positions are
 * neither clamped nor merged: a loop has no ends, and pages far from the
 * current one may lie past the scroll range until the track rotates again.
 */
export function loopPages(track: CarouselTrack, view: CarouselView, first: number): CarouselPage[] {
  const boxes = placeSlides(track, first);
  return loopGroups(track, view).map((group) => pageOf(boxes, group, view));
}

/**
 * Whether a track is long enough to go round seamlessly: the scroll range
 * holds a page's step to either side of the current page.
 */
export function canLoop(track: CarouselTrack, view: CarouselView): boolean {
  const groups = loopGroups(track, view);
  if (groups.length < 2) return false;
  const boxes = placeSlides(track, 0);
  const length = track.sizes.reduce((sum, size) => sum + size + track.gap, 0);
  let step = 0;
  groups.forEach((group, index) => {
    const next = groups[(index + 1) % groups.length] ?? group;
    const from = boxes[group[0] ?? 0]?.start ?? 0;
    const to = boxes[next[0] ?? 0]?.start ?? 0;
    step = Math.max(step, (to - from + length) % length);
  });
  return view.maxScroll >= 2 * step - 1;
}

/**
 * The slide a looping carousel should show first, among the pages' leaders,
 * so the slides showing at scroll position `at` keep the most room on both
 * sides and, with `to`, the page it heads for rests in range the way it
 * heads. Returns that slide and how far the scroll position moves to keep
 * the same slides in view, or null when no rotation fits. The current
 * rotation wins ties, and with `lazy`, wins whenever it fits.
 */
export function loopRotation(
  track: CarouselTrack,
  view: CarouselView,
  at: { readonly position: number; readonly first: number },
  to?: { readonly page: number; readonly heading: 1 | -1 },
  lazy = false,
): { readonly first: number; readonly delta: number } | null {
  const groups = loopGroups(track, view);
  const now = placeSlides(track, at.first);
  // The slide at the snapport's start, which stays where it is.
  const edge = at.position + view.paddingStart;
  let anchor = at.first;
  now.forEach((box, index) => {
    if (box.start <= edge + 0.5 && box.start > (now[anchor]?.start ?? 0)) anchor = index;
  });
  const leaders = groups.map((group) => group[0] ?? 0);
  if (leaders.includes(at.first)) leaders.unshift(at.first);
  let best: { first: number; delta: number; room: number } | null = null;
  for (const first of leaders) {
    const boxes = first === at.first ? now : placeSlides(track, first);
    const delta = (boxes[anchor]?.start ?? 0) - (now[anchor]?.start ?? 0);
    const position = at.position + delta;
    let room = Math.min(position, view.maxScroll - position);
    if (to !== undefined) {
      const target = pageOf(boxes, groups[to.page] ?? [0], view).position;
      // It must lie the way the carousel heads, or right where it is.
      if ((target - position) * to.heading < -0.5) continue;
      room = Math.min(room, target, view.maxScroll - target);
    }
    if (room < -0.5) continue;
    if (best === null || room > best.room + 0.5) best = { first, delta, room };
    if (lazy && first === at.first) break;
  }
  return best === null ? null : { first: best.first, delta: best.delta };
}

/** The index of the page resting nearest `position`, or -1 without pages. */
export function nearestPage(pages: readonly { readonly position: number }[], position: number): number {
  let best = -1;
  pages.forEach((page, index) => {
    const current = pages[best];
    if (current === undefined || Math.abs(page.position - position) < Math.abs(current.position - position)) {
      best = index;
    }
  });
  return best;
}

/**
 * Whether a slide counts as in view at `position`: at least half of it shows,
 * or, for a slide larger than the viewport, it fills at least half of it.
 */
export function isSlideInView(slide: CarouselSlideBox, position: number, viewport: number): boolean {
  const shown = Math.min(slide.start + slide.size, position + viewport) - Math.max(slide.start, position);
  return shown >= Math.min(slide.size, viewport) / 2 - 0.5;
}

/** The page after or before `page` (from 1), wrapping with `loop`. Returns `page` at an end. */
export function stepPage(page: number, by: 1 | -1, count: number, loop: boolean): number {
  const next = page + by;
  if (next >= 1 && next <= count) return next;
  if (!loop || count < 2) return page;
  return next < 1 ? count : 1;
}

/**
 * Pulls a drag past an end of the scroll range back like a rubber band: the
 * further past, the less it moves, never more than `dimension`.
 */
export function rubberBand(overshoot: number, dimension: number, constant = 0.55): number {
  if (overshoot === 0 || dimension <= 0) return 0;
  const sign = Math.sign(overshoot);
  const distance = Math.abs(overshoot);
  return sign * (1 - 1 / ((distance * constant) / dimension + 1)) * dimension;
}
