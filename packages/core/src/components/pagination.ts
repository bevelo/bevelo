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

import { defineComponent, prop } from "../component";
import type { Description } from "../render";
import { createRovingFocus } from "../engines/roving";
import type { RovingFocus } from "../engines/roving";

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

export const pagination = defineComponent({
  name: "pagination",
  props: {
    /** The host's current page. A present value makes the pagination
     * controlled: presses are reported and the rendered page is the host's. */
    page: prop.data<number>(),
    /** What is current when the host does not control it. */
    defaultPage: prop.number(1),
    /** Total pages, at least one. */
    pageCount: prop.number(1),
    /** Neighbours on each side of the current page. */
    siblingCount: prop.number(1),
    disabled: prop.boolean(false),
    /** Accessible name of the nav. */
    label: prop.text("Pagination"),
    /** Reports a page the user asked for, already clamped. */
    onChange: prop.fn<(page: number) => void>().aliasedAs("onPageChange"),
  },
  setup({ props, signal }) {
    // The uncontrolled page. Written only while `page` is absent, so a
    // controlled pagination never renders a page the host did not hand over —
    // and a press reports on both paths, so a host can switch to controlling it
    // without losing an interaction.
    const uncontrolled = signal(props.peek().defaultPage);

    let root: HTMLElement | undefined;
    let list: HTMLElement | undefined;
    let engine: RovingFocus | undefined;

    const requestedPage = (): number => props.peek().page ?? uncontrolled.peek();

    const currentPage = (): number => clampPage(requestedPage(), props.peek().pageCount);

    const stopEngine = (): void => {
      engine?.destroy();
      engine = undefined;
    };

    // The page list is patched before the nav ref runs, so a refresh here sees
    // the buttons the user will. Only page buttons are roving items: Previous
    // and Next stay in the tab order at either end.
    const syncEngine = (): void => {
      if (!list) {
        return;
      }
      if (props.peek().disabled) {
        stopEngine();
        return;
      }
      if (!engine) {
        engine = createRovingFocus(list, {
          itemSelector: "button[data-page]",
          orientation: "horizontal",
          loop: false,
        });
        return;
      }
      engine.refresh();
    };

    const report = (target: number): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const next = clampPage(target, p.pageCount);
      if (p.page === undefined) {
        uncontrolled.set(next);
      }
      p.onChange?.(next);
    };

    return {
      api: {
        /** The page currently rendered, after clamping. */
        get page(): number {
          return currentPage();
        },
        /** Reports a page change, clamped; useful for host-driven shortcuts. */
        goTo(page: number) {
          report(page);
        },
      },
      mount(element) {
        root = element;
        list = element.querySelector("ul") ?? list;
        syncEngine();
        return () => {
          stopEngine();
          root = undefined;
          list = undefined;
        };
      },
      view() {
        const p = props();
        const count = normalizeCount(p.pageCount);
        const page = clampPage(p.page ?? uncontrolled(), p.pageCount);
        const range = paginationRange(page, p.pageCount, p.siblingCount);
        const previousDisabled = p.disabled || page <= 1;
        const nextDisabled = p.disabled || page >= count;

        const pageButton = (number: number): Description => {
          const active = number === page;
          return {
            tag: "button",
            attrs: {
              type: "button",
              "data-page": number,
              "data-state": active ? "current" : "idle",
              "data-current": active ? "" : undefined,
              "aria-current": active ? "page" : undefined,
              "aria-label": "Page " + number,
              "data-slot": "pagination-link",
              "aria-disabled": p.disabled ? "true" : undefined,
              disabled: p.disabled ? true : undefined,
            },
            on: { click: () => report(number) },
            children: [String(number)],
          };
        };

        const stepButton = (direction: "previous" | "next", disabled: boolean): Description => {
          const label = direction === "previous" ? "Previous page" : "Next page";
          return {
            tag: "button",
            key: direction,
            attrs: {
              type: "button",
              "aria-label": label,
              "data-direction": direction,
              ...STEP_PARTS[direction],
              "data-state": disabled ? "disabled" : "idle",
              "aria-disabled": disabled ? "true" : undefined,
              disabled: disabled ? true : undefined,
            },
            on: {
              click: () => report(direction === "previous" ? page - 1 : page + 1),
            },
            children: [direction === "previous" ? "Previous" : "Next"],
          };
        };

        // First and last are their own controls, not a long range: the reference
        // draws them at either end of the list, and a reader who knows the page
        // they want should not have to press Next ten times.
        const edgeButton = (edge: "first" | "last", disabled: boolean): Description => {
          const label = edge === "first" ? "First page" : "Last page";
          return {
            tag: "button",
            key: edge,
            attrs: {
              type: "button",
              "aria-label": label,
              "data-direction": edge,
              // The edge controls are the same kind of part as the step
              // buttons, so they get a name of their own rather than borrowing
              // "previous"/"next" (which mean one page, not the end).
              ...STEP_PARTS[edge],
              "data-state": disabled ? "disabled" : "idle",
              "aria-disabled": disabled ? "true" : undefined,
              disabled: disabled ? true : undefined,
            },
            on: {
              click: () => report(edge === "first" ? 1 : count),
            },
            children: [edge === "first" ? "First" : "Last"],
          };
        };

        const listItem = (key: string, children: readonly Description[]): Description => ({
          tag: "li",
          key,
          attrs: { "data-slot": "pagination-item" },
          children,
        });

        const rangeItems = range.map((item) =>
          item.type === "page"
            ? listItem("page:" + item.page, [pageButton(item.page)])
            : {
                tag: "li",
                key: "ellipsis:" + item.side,
                attrs: { "data-ellipsis": item.side, "data-slot": "pagination-ellipsis" },
                children: [
                  {
                    tag: "span",
                    attrs: { "aria-hidden": "true", "data-ellipsis": item.side },
                    children: ["\u2026"],
                  },
                ],
              },
        );

        return {
          tag: "nav",
          attrs: {
            "data-slot": "pagination",
            "aria-label": p.label,
            "aria-disabled": p.disabled ? "true" : undefined,
            "data-page": page,
            "data-page-count": count,
            "data-disabled": p.disabled ? "" : undefined,
          },
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
                return;
              }
              if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") {
                return;
              }
              const target = event.target;
              const button = target instanceof Element ? target.closest("button") : null;
              if (!(button instanceof HTMLElement) || !root?.contains(button)) {
                return;
              }
              if (button.hasAttribute("disabled")) {
                return;
              }
              event.preventDefault();
              const number = button.dataset.page;
              if (number !== undefined) {
                report(Number(number));
                return;
              }
              const direction = button.dataset.direction;
              if (direction === "previous") {
                report(page - 1);
              } else if (direction === "next") {
                report(page + 1);
              } else if (direction === "first") {
                report(1);
              } else if (direction === "last") {
                report(count);
              }
            },
          },
          children: [
            {
              tag: "ul",
              attrs: { "data-slot": "pagination-list" },
              ref: (element) => {
                if (element instanceof HTMLElement) {
                  list = element;
                  syncEngine();
                }
              },
              children: [
                listItem("first", [edgeButton("first", previousDisabled)]),
                listItem("previous", [stepButton("previous", previousDisabled)]),
                ...rangeItems,
                listItem("next", [stepButton("next", nextDisabled)]),
                listItem("last", [edgeButton("last", nextDisabled)]),
              ],
            },
          ],
        };
      },
    };
  },
});