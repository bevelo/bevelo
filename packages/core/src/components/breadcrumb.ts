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

import { defineComponent, prop } from "../component";
import type { Child, Description } from "../render";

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

export const breadcrumb = defineComponent({
  name: "breadcrumb",
  props: {
    items: prop.list<BreadcrumbItem>([]),
    /** The most entries to show before the middle is replaced by a gap. */
    maxItems: prop.number(4),
    /** What sits between two entries; decorative. */
    separator: prop.text("/"),
    /** The nav's accessible name. */
    label: prop.text("Breadcrumb"),
    /** Reports a followed link, with the event so the host can route it. */
    onNavigate: prop.fn<(item: BreadcrumbItem, event: Event) => void>(),
  },
  setup({ props }) {
    return {
      view() {
        const p = props();
        const entries = breadcrumbTrail(p.items, p.maxItems);
        const children: Child[] = [];
        entries.forEach((entry, position) => {
          if (entry.kind === "gap") {
            children.push({
              tag: "li",
              key: "gap",
              attrs: {
                "data-slot": "breadcrumb-ellipsis",
                "data-part": "ellipsis",
                "aria-hidden": "true",
              },
              children: ["\u2026"],
            });
            return;
          }
          const current = entry.index === p.items.length - 1;
          const link: Description =
            current || entry.item.href === undefined
              ? {
                  tag: "span",
                  attrs: {
                    "data-slot": current ? "breadcrumb-page" : "breadcrumb-text",
                    "data-part": current ? "page" : "text",
                    "aria-current": current ? "page" : undefined,
                  },
                  children: [entry.item.label],
                }
              : {
                  tag: "a",
                  attrs: {
                    href: entry.item.href,
                    "data-slot": "breadcrumb-link",
                    "data-part": "link",
                    "data-index": entry.index,
                  },
                  on: {
                    click: (event) => {
                      const navigate = props.peek().onNavigate;
                      if (navigate === undefined) {
                        return;
                      }
                      // A host that routes client-side cancels the browser's own
                      // navigation; one that does not gets a normal link press.
                      navigate(entry.item, event);
                    },
                  },
                  children: [entry.item.label],
                };
          children.push({
            tag: "li",
            key: "item-" + String(entry.index),
            attrs: { "data-slot": "breadcrumb-item", "data-part": "item" },
            children: [
              link,
              current || position === entries.length - 1
                ? null
                : {
                    tag: "span",
                    attrs: {
                      "data-slot": "breadcrumb-separator",
                      "data-part": "separator",
                      "aria-hidden": "true",
                    },
                    children: [p.separator],
                  },
            ],
          });
        });

        return {
          tag: "nav",
          attrs: {
            "data-slot": "breadcrumb",
            "aria-label": p.label === "" ? undefined : p.label,
          },
          children: [
            {
              tag: "ol",
              attrs: { "data-slot": "breadcrumb-list" },
              children,
            },
          ],
        };
      },
    };
  },
});
