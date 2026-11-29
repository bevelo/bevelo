// The breadcrumb primitive: the trail as data, plus one slot per role.
//
// The truncation maths stays where it already is (`breadcrumbTrail` in the
// view-based component) and the data model with it: this module derives the
// visible entries from the options and gives each entry's elements their
// attributes. The text of a crumb is the wrapper's children — SlotDefinition
// carries no content — so a wrapper maps the entries the root state reports and
// asks for the matching part by position.
//
// A part name is a role here: `item`, `link`, `page`, `text`, `separator` and
// `ellipsis`, each addressed by the entry's position in the rendered trail.
// The link's `data-index` stays the item's index in the host's list, which is
// what a router handler reports.

//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.
import { definePrimitive } from "../primitive";
import type { PartAddress } from "../primitive";
import { breadcrumbTrail } from "./breadcrumb-logic";
import type { BreadcrumbEntry, BreadcrumbItem } from "./breadcrumb-logic";

export type PrimitiveBreadcrumbOptions = {
  items?: readonly BreadcrumbItem[];
  /** The most entries to show before the middle is replaced by a gap. */
  maxItems?: number;
  /** What sits between two entries; decorative. */
  separator?: string;
  /** The nav's accessible name. */
  label?: string;
  /** Reports a followed link, with the event so the host can route it. */
  onNavigate?: (item: BreadcrumbItem, event: unknown) => void;
};

export type PrimitiveBreadcrumbState = {
  /** The host's list, kept so a sync can tell whether the trail must be rebuilt. */
  items: readonly BreadcrumbItem[];
  maxItems: number;
  /** The entries the trail renders: items and at most one gap. */
  entries: readonly BreadcrumbEntry[];
  count: number;
};

const NO_ITEMS: readonly BreadcrumbItem[] = [];
const DEFAULT_MAX = 4;

function itemsOf(options: PrimitiveBreadcrumbOptions): readonly BreadcrumbItem[] {
  return options.items ?? NO_ITEMS;
}

function trailOf(options: PrimitiveBreadcrumbOptions): readonly BreadcrumbEntry[] {
  return breadcrumbTrail(itemsOf(options), options.maxItems ?? DEFAULT_MAX);
}

function entryOf(
  options: PrimitiveBreadcrumbOptions,
  address: PartAddress,
): BreadcrumbEntry | undefined {
  return trailOf(options)[address.index ?? 0];
}

/** Whether the entry names the page the user is on. */
function isCurrent(options: PrimitiveBreadcrumbOptions, entry: BreadcrumbEntry): boolean {
  return entry.kind === "item" && entry.index === itemsOf(options).length - 1;
}

function entryIndex(address: PartAddress): number {
  return address.index ?? 0;
}

export const breadcrumbPrimitive = definePrimitive<
  PrimitiveBreadcrumbOptions,
  PrimitiveBreadcrumbState
>({
  name: "breadcrumb",
  defaults: { items: NO_ITEMS, maxItems: DEFAULT_MAX, separator: "/", label: "Breadcrumb" },
  options: {
    items: "value",
    maxItems: "number",
    separator: "string",
    label: "string",
    onNavigate: "callback",
  },
  state: (options) => {
    const items = itemsOf(options);
    const maxItems = options.maxItems ?? DEFAULT_MAX;
    const entries = breadcrumbTrail(items, maxItems);
    return { items, maxItems, entries, count: entries.length };
  },
  sync: (options, state) => {
    const items = itemsOf(options);
    const maxItems = options.maxItems ?? DEFAULT_MAX;
    // Comparing the inputs, not the trail: a fresh array every update would
    // notify on every render and the adapters re-render on notify. A host that
    // rebuilds its items array on every render still gets one notify per host
    // render, because the identity it passed last is what the next update sees.
    if (items === state.items && maxItems === state.maxItems) {
      return undefined;
    }
    const entries = breadcrumbTrail(items, maxItems);
    return { items, maxItems, entries, count: entries.length };
  },
  slots: (state, options) => ({
    root: {
      tag: "nav",
      state: () => ({
        entries: state.entries,
        count: state.count,
        // The host's list length, not the entry count: "current" is the last item
        // of the list even when the middle was collapsed.
        lastIndex: itemsOf(options).length - 1,
        label: options.label ?? "Breadcrumb",
        separator: options.separator ?? "/",
      }),
      attrs: () => ({
        "data-slot": "breadcrumb",
        "aria-label": options.label === "" ? undefined : (options.label ?? "Breadcrumb"),
      }),
    },
    list: {
      tag: "ol",
      attrs: () => ({ "data-slot": "breadcrumb-list" }),
    },
    item: {
      tag: "li",
      when: (_current, current, address) => {
        const entry = entryOf(current, address);
        return entry !== undefined && entry.kind === "item";
      },
      state: (_current, current, address) => {
        const entry = entryOf(current, address);
        return {
          entry,
          position: entryIndex(address),
          current: entry === undefined ? false : isCurrent(current, entry),
        };
      },
      attrs: () => ({ "data-slot": "breadcrumb-item", "data-part": "item" }),
    },
    link: {
      tag: "a",
      when: (_current, current, address) => {
        const entry = entryOf(current, address);
        return (
          entry !== undefined &&
          entry.kind === "item" &&
          !isCurrent(current, entry) &&
          entry.item.href !== undefined
        );
      },
      state: (_current, current, address) => {
        const entry = entryOf(current, address);
        return {
          item: entry?.kind === "item" ? entry.item : undefined,
          index: entry?.kind === "item" ? entry.index : undefined,
          position: entryIndex(address),
        };
      },
      attrs: (_current, current, address) => {
        const entry = entryOf(current, address);
        return {
          href: entry?.kind === "item" ? entry.item.href : undefined,
          "data-slot": "breadcrumb-link",
          "data-part": "link",
          "data-index": entry?.kind === "item" ? entry.index : undefined,
        };
      },
      on: (_current, current, ctx, address) => ({
        click: (event) => {
          const entry = entryOf(current, address);
          if (entry === undefined || entry.kind !== "item") {
            return;
          }
          // A host that routes client-side cancels the browser's own
          // navigation; one that does not gets a normal link press.
          ctx.emit("onNavigate", entry.item, event);
        },
      }),
    },
    page: {
      tag: "span",
      when: (_current, current, address) => {
        const entry = entryOf(current, address);
        return entry !== undefined && entry.kind === "item" && isCurrent(current, entry);
      },
      state: (_current, current, address) => {
        const entry = entryOf(current, address);
        return {
          item: entry?.kind === "item" ? entry.item : undefined,
          position: entryIndex(address),
          current: true,
        };
      },
      attrs: () => ({
        "data-slot": "breadcrumb-page",
        "data-part": "page",
        "aria-current": "page",
      }),
    },
    text: {
      tag: "span",
      when: (_current, current, address) => {
        const entry = entryOf(current, address);
        return (
          entry !== undefined &&
          entry.kind === "item" &&
          !isCurrent(current, entry) &&
          entry.item.href === undefined
        );
      },
      state: (_current, current, address) => {
        const entry = entryOf(current, address);
        return {
          item: entry?.kind === "item" ? entry.item : undefined,
          position: entryIndex(address),
        };
      },
      attrs: () => ({ "data-slot": "breadcrumb-text", "data-part": "text" }),
    },
    separator: {
      tag: "span",
      when: (_current, current, address) => {
        const entries = trailOf(current);
        const entry = entries[entryIndex(address)];
        const position = entryIndex(address);
        return (
          entry !== undefined &&
          entry.kind === "item" &&
          !isCurrent(current, entry) &&
          position < entries.length - 1
        );
      },
      state: (_current, current, address) => ({
        separator: current.separator ?? "/",
        position: entryIndex(address),
      }),
      attrs: () => ({
        "data-slot": "breadcrumb-separator",
        "data-part": "separator",
        "aria-hidden": "true",
      }),
    },
    ellipsis: {
      tag: "li",
      when: (_current, current, address) => {
        const entry = entryOf(current, address);
        return entry !== undefined && entry.kind === "gap";
      },
      state: () => ({ label: "\u2026" }),
      attrs: () => ({
        "data-slot": "breadcrumb-ellipsis",
        "data-part": "ellipsis",
        "aria-hidden": "true",
      }),
    },
  }),
});
